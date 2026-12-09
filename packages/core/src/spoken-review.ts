import {accessSync,constants,statSync} from "node:fs";
import {createHash} from "node:crypto";
import {delimiter,join} from "node:path";
import type {CutPlan,SpeechSegment} from "./types.js";
import {timelineCues} from "./timeline-captions.js";
import {codexReview} from "./codex-review.js";
import {llmReview,type LlmConfig,type VerdictItem} from "./review.js";
import {verifySemantic} from "./verify-semantic.js";
import {reviewBatches} from "./review-batches.js";
import type {TranscribeOptions} from "./transcribe.js";

export function codexExecutable() {
    const bundled = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
    const name=process.platform==="win32"?"codex.exe":"codex";
    const candidates=process.env.ROUGHCUT_CODEX?[process.env.ROUGHCUT_CODEX]:[bundled,"/Applications/Codex.app/Contents/Resources/codex",...(process.env.PATH??"").split(delimiter).filter(Boolean).map(dir=>join(dir,name)), "/opt/homebrew/bin/codex","/usr/local/bin/codex"];
    return candidates.find(path=>{try{accessSync(path,constants.X_OK);return statSync(path).isFile();}catch{return false;}});

  }

export function createSpokenReviewer() {
  let checkpoint: {key:string; batches:Map<number,VerdictItem[]>} | undefined;
  return async function review(path:string, plan:CutPlan, segments:SpeechSegment[], config:LlmConfig|"codex",
    opts:TranscribeOptions, semanticPolicy:string, executable:string|undefined,
    current:()=>boolean, report:(stage:string,done:number,total:number)=>void) {
      const adjusted=plan.transcript?.boundaries?.some(m=>m.accepted)||Object.keys(plan.transcript?.cueEdits??{}).length;
      const captionContext=adjusted?"\n以下为当前保留字幕，仅用于理解断句。删除决定仍必须按原始段号及原音范围核对："+JSON.stringify(timelineCues(plan).map(c=>[c.id,c.text])):"";
      const instructions = semanticPolicy + captionContext + "\n按提供的时间段作为最小编辑单元。跨段短语可连续标记，不能安全分开的保留。逐条返回 JSON 数组，每项含 id、verdict、reason。keep 表示保留，drop 表示候选删除，review 仅用于有明确删减价值但需试听的候选。keep 的 reason 返回空字符串；drop 和 review 用一句短语说明理由。";

      if (config === "codex") {
        report("模型分析",0,1);
        const prompt = semanticPolicy + captionContext + '\n通读全文，已有时间段是最小编辑单元。只返回有明确删减价值的候选，其余默认保留。纯 JSON 对象 {"last":最后段号,"edits":[{"id":段号,"verdict":"drop或review","anchor":"逐字原文","reason":"简短原因"}]}。每个段号只输出一次。完整可删段用drop，需试听用review。';
        const verdicts = await codexReview(segments,{executable,instructions:prompt,sparse:true});
        report("模型分析",1,1);
        return verifySemantic(path,plan,verdicts,opts,current,(done,count)=>report("切口复核",done,count));
      }
      const key = createHash("sha256").update(JSON.stringify([path, statSync(path).mtimeMs, segments, config, instructions])).digest("hex");
      if (checkpoint?.key !== key) checkpoint = { key, batches: new Map() };
      const saved = checkpoint;
      const size = 20;
      const total = Math.ceil(segments.length / size);
      const batches = await reviewBatches(total, saved.batches, async n => {
        if (!current()) throw new Error("素材已切换");
        const start = n * size;
        const batch = segments.slice(start, start + size);
        const context = (rows: SpeechSegment[]) => rows.map(s => s.text).join(" ");
        const prompt = instructions + "\n仅评判本批编号；以下相邻原话仅供理解。前文：" +
          context(segments.slice(Math.max(0,start-2),start)) + "\n后文：" + context(segments.slice(start+size,start+size+2));
        try {
          const result = await llmReview(batch, config, fetch, prompt);
          const ids = new Set(result.map(v => v.id));
          if (result.length !== batch.length || batch.some(s => !ids.has(s.id))) throw new Error("模型返回的段落编号不完整");
          if (!current()) throw new Error("素材已切换");
          return result;
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          const reason = /timed out|timeout/i.test(detail) ? "等待模型超时" : /authentication|401/i.test(detail) ? "模型认证失败" : "模型请求失败";
          throw new Error(`第 ${n+1}/${total} 批：${reason}。可重试未完成批次。`);
        }
      }, done => report("模型分析", done, total));
      const verified = await verifySemantic(path, plan, structuredClone(batches.flat()), opts, current,
        (done, count) => report("切口复核", done, count));
      if (current()) checkpoint = undefined;
      return verified;
  };
}
