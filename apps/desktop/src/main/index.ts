import {timelineCues} from "@roughcut/core/pure";
import {sourceData,sourceKey,sourceAudio,releaseAnalysis} from "./source-analysis";
import type {SessionPayload,ThumbsPayload} from "./session";
import {trackOverview} from "./track-overview";
import {renderProject,type RenderClip} from "./project-render";
import { proofread } from "./proofread";
import { editStages } from "./stages";
import { reviewBatches } from "./review-batches";
import {writeFile,rename,rm} from "node:fs/promises";
import { randomUUID,createHash } from "node:crypto";
import type { VerdictItem } from "@roughcut/core";
import semanticPolicy from "../../../../docs/policies/semantic-edit-v1.md?raw";
import { verifySemantic } from "./verify-semantic";
import type { CutPlan, TranscribeOptions } from "@roughcut/core";
import { accessSync, constants, existsSync, createReadStream, statSync, writeFileSync } from "node:fs";
import { dirname,delimiter, extname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import {
  BrowserWindow,
  app,
  dialog,
  ipcMain,
  protocol,
  shell,
} from "electron";
import {
  roughStagePreview, roughStageChild, stageAnalysis, recomputeInstance, analyzeAudio, uncutPlan, type AnalysisParams,
  timedWhisperRows,
  probeMedia, videoFrameTimes, type PresenterLayout,
  assertPlan,
  buildReport,
  exportCut,
  isAudioOnlyPath,
  llmReview,
  codexReview,
  reviewTestSamples,
  testReviewSettings,
  normalizePlan,
  transcribeAudio,
  whisperAvailable,
  type LlmConfig,
  type SpeechSegment,
} from "@roughcut/core";
import { lastImportFolder, rememberImport } from "./import-folder.js";
import { MediaSession, fromMediaUrl, toMediaUrl } from "./session.js";

const subtitleFiles = new Map([
  ["notosanssc", "NotoSansSC[wght].ttf"],
  ["notoserifsc", "NotoSerifSC[wght].ttf"],
  ["mashanzheng", "MaShanZheng-Regular.ttf"],
]);
let session = new MediaSession();
const prepared=new Map<string,{key:string;owner:MediaSession;payload:Promise<SessionPayload>;proxy?:string;thumbs?:ThumbsPayload}>();


import {english} from "../shared/english";
let interfaceEnglish = false;
ipcMain.on("interface:language", (_event, language:unknown) => { interfaceEnglish = language === "en"; });
const dialogLabel = (label:string) => interfaceEnglish ? english[label] ?? label : label;

const smokeIndex = process.argv.indexOf("--smoke");
const SMOKE = smokeIndex >= 0;
const smokeVideo = SMOKE ? process.argv[smokeIndex + 1] : undefined;
/** With --smoke-play, start compact preview and capture a burst of frames. */
const SMOKE_PLAY = process.argv.includes("--smoke-play");
/** With --smoke-review, transcribe + review before the screenshot. */
const SMOKE_REVIEW = process.argv.includes("--smoke-review");
const SMOKE_OUT = resolve(process.cwd(), "smoke.png");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "rcmedia",
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true },
  },
]);

function createWindow(): BrowserWindow {
  const icon = join(import.meta.dirname, "../renderer/scissors.png");
  if (existsSync(icon) && !process.env.ROUGHCUT_HIDDEN_TEST) app.dock?.setIcon(icon);
  const win = new BrowserWindow({
    show: !process.env.ROUGHCUT_HIDDEN_TEST,
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#131313",
    title: "RoughCut",
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.mjs"),
      contextIsolation: true,
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({url,frameName}) =>
    url === "about:blank" && frameName === "roughcut-inspector"
      ? {action:"allow", overrideBrowserWindowOptions:{minWidth:360,minHeight:360,
          show:!process.env.ROUGHCUT_HIDDEN_TEST, backgroundColor:"#191c23",autoHideMenuBar:true}}
      : {action:"deny"});
  win.webContents.on("did-create-window",child=>{
    child.webContents.on("will-navigate",e=>e.preventDefault());
    child.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  });
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(join(import.meta.dirname, "../renderer/index.html"));
  }
  return win;
}

/** Capture N frames during playback to prove the preview actually moves. */
async function captureSeries(win: BrowserWindow, count: number, gapMs: number): Promise<void> {
  for (let i = 1; i <= count; i++) {
    const out = resolve(process.cwd(), `smoke-play-${String(i).padStart(2, "0")}.png`);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const image = await win.webContents.capturePage();
        if (image.isEmpty()) throw new Error("empty capture");
        writeFileSync(out, image.toPNG());
        console.log(`frame ${i}/${count} -> ${out}`);
        break;
      } catch (err) {
        console.error(`frame ${i} attempt ${attempt} failed:`, err);
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    await new Promise((r) => setTimeout(r, gapMs));
  }
  app.exit(0);
}

async function captureSmoke(win: BrowserWindow): Promise<void> {
  // capturePage can transiently fail (compositor "UnknownVizError"); retry.
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      win.focus();
      const image = await win.webContents.capturePage();
      if (image.isEmpty()) throw new Error("empty capture");
      writeFileSync(SMOKE_OUT, image.toPNG());
      console.log(`smoke screenshot -> ${SMOKE_OUT}`);
      app.exit(0);
      return;
    } catch (err) {
      console.error(`smoke capture attempt ${attempt} failed:`, err);
      await new Promise((r) => setTimeout(r, 900));
    }
  }
  app.exit(1);
}

void app.whenReady().then(() => {
  const MIME: Record<string, string> = {
    ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
  };

  // Serve local media with proper HTTP Range support. Chromium's media stack
  // seeks by issuing Range requests; without a 206 response it assumes the
  // source is unseekable and every seek snaps back to 0 — which shows up as
  // "the preview freezes on the first frame".
  protocol.handle("rcmedia", (request) => {
    try {
      const filePath = fromMediaUrl(request.url);
      const stat = statSync(filePath);
      const mime = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
      const range = request.headers.get("Range");
      const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null;
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
        if (start >= stat.size || end < start) {
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${stat.size}` },
          });
        }
        const stream = Readable.toWeb(
          createReadStream(filePath, { start, end }),
        ) as ReadableStream;
        return new Response(stream, {
          status: 206,
          headers: {
            "Content-Type": mime,
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Content-Length": String(end - start + 1),
          },
        });
      }
      const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Accept-Ranges": "bytes",
          "Content-Length": String(stat.size),
        },
      });
    } catch (err) {
      console.error(`[rcmedia] failed for ${request.url}:`, err);
      return new Response(`Bad media request: ${String(err)}`, { status: 400 });
    }
  });

  ipcMain.handle("subtitle:font", async (_event, id: string) => {
    const filename = subtitleFiles.get(id);
    if (!filename) throw new Error("未知字幕字体");
    const { readFile } = await import("node:fs/promises");
    return Uint8Array.from(await readFile(join(app.getPath("appData"), "RoughCut", "fonts", id, filename))).buffer;
  });
  const win = createWindow();

  ipcMain.handle("layout:release", (_e, url: string) => session.releasePreview(fromMediaUrl(url)));
  ipcMain.handle("layout:frames", (_e, path: string) => videoFrameTimes(path));
  ipcMain.handle("layout:asset", async () => {
    const result = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: [
      { name: dialogLabel("图片或视频"), extensions: ["png","jpg","jpeg","webp","mp4","mov","webm","m4v"] }
    ] });
    if (result.canceled) return null;
    return probeMedia(result.filePaths[0]);
  });
  ipcMain.handle("layout:preview", async (_e, planJson: unknown, presenter: PresenterLayout,seamCurves?:[number,number][][]) => {
    const output = session.previewPath();
    try {
      await exportCut(normalizePlan(assertPlan(planJson)), { output, presenter,seamCurves, preset: "ultrafast" });
      return toMediaUrl(output);
    } catch (error) {
      session.releasePreview(output);
      throw error;
    }
  });

  ipcMain.handle("project:prepareClip", async (_event, path:string, size:number, params:AnalysisParams) => {
    const media = await sourceData(path).media;
    if (media.sizeBytes !== size) throw Error("素材文件已变化");
    const saved=editStages(join(app.getPath("userData"),"edit-stages"),path).plan;
    if(saved?.confirmedStage) return saved;
    return uncutPlan(media,params);
  });
  ipcMain.handle("project:recompute", async (_event, previous:CutPlan, params:AnalysisParams)=>{
    const plan=assertPlan(previous);
    const source=plan.confirmedStage?.originalMedia ?? plan.input;
    const media=await probeMedia(source.path);
    if(media.sizeBytes!==source.sizeBytes) throw Error("素材文件已变化");
    if(!media.audio) throw Error("片段没有音轨");
    const raw=await sourceAudio(media.path);
    const analysis=plan.confirmedStage ? stageAnalysis(raw,plan.input.durationSec,plan.confirmedStage.sourceKeep) : raw;
    return recomputeInstance(plan.input,analysis,params,plan);
  });
  ipcMain.handle("project:overview", (_e,path:string,level:"wave"|"coarse"|"detail")=>trackOverview(path,level));
  ipcMain.handle("project:probe", (_e,path:string)=>sourceData(path).media);
  ipcMain.handle("project:render", async (_e, clips:RenderClip[], output?:string)=>{
    const dest=output ?? session.previewPath();
    try {await renderProject(clips,dest,r=>win.webContents.send("export:progress",r));}
    catch(e){if(!output) session.releasePreview(dest);throw e;}
    return output ?? toMediaUrl(dest);
  });
  ipcMain.handle("dialog:selectVideo", async (_e,multiple=false) => {
    const userData = app.getPath("userData");
    const folder = await lastImportFolder(userData);
    const res = await dialog.showOpenDialog(win, {
      ...(folder ? { defaultPath: folder } : {}),
      title: dialogLabel("选择口播视频"),
      filters: [
        { name: dialogLabel("媒体文件"), extensions: ["mp4", "mov", "mkv", "m4v", "webm", "wav", "mp3", "m4a", "flac","jpg","jpeg","png","webp"] },
        { name: dialogLabel("所有文件"), extensions: ["*"] },
      ],
      properties: multiple ? ["openFile","multiSelections"] : ["openFile"],
    });
    const file = res.canceled ? undefined : res.filePaths[0];
    if (!file) return null;
    await rememberImport(userData, file);
    return multiple ? res.filePaths : file;
  });

  let subtitleDestination: string | undefined;
  ipcMain.handle("subtitles:write", async (_event, path:string, text:string) => {
    if (path !== subtitleDestination || extname(path).toLowerCase() !== ".srt" || !text.trim()) throw Error("请选择字幕保存位置");
    const temporary=join(dirname(path),randomUUID()+".tmp");
    try {
      await writeFile(temporary,text,{encoding:"utf8",flag:"wx"});
      await rename(temporary,path);
      subtitleDestination=undefined;
    } finally {await rm(temporary,{force:true});}
  });
  ipcMain.handle("dialog:selectSave", async (_e, defaultPath: string) => {
    const subtitles=extname(defaultPath).toLowerCase()===".srt";
    const res = await dialog.showSaveDialog(win, {
      title: subtitles ? dialogLabel("导出字幕") : isAudioOnlyPath(defaultPath) ? dialogLabel("导出音频") : dialogLabel("导出成片"),
      defaultPath,
      filters: subtitles ? [{name:dialogLabel("SubRip 字幕"),extensions:["srt"]}] : isAudioOnlyPath(defaultPath)
        ? [{ name: dialogLabel("音频文件"), extensions: ["wav", "flac", "m4a", "mp3"] }]
        : [{ name: dialogLabel("MP4 视频"), extensions: ["mp4"] }],
    });
    if(subtitles && !res.canceled)subtitleDestination=res.filePath;
    return res.canceled ? null : res.filePath;
  });

  const stageDirectory=join(app.getPath("userData"),"edit-stages");
  ipcMain.handle("plan:confirm",async (_e, plan:CutPlan,revision:number,clipId?:string,base?:CutPlan)=>{
    if ((plan.confirmedStage?.original ?? plan.input.path)!==session.currentPath) throw Error("当前素材已切换");
    const {count,duration}=roughStagePreview(plan);
    if (!count || !duration) throw Error("请至少保留一段可播放内容并选择要移除的静音");
    const original=plan.confirmedStage?.original??plan.input.path;
    const child = roughStageChild(plan, plan.confirmedStage?.originalMedia ?? plan.input);
    return editStages(stageDirectory,original,revision,base??plan,undefined,"粗剪前","pause",child,clipId);
  });
  ipcMain.handle("plan:stages", (_event, media: string, revision?: number, plan?: CutPlan, target?: number, name?: string, cutGroup?: "pause" | "segment", clipId?:string, inheritLegacy?:boolean) => {
    if (plan && (plan.confirmedStage?.original ?? plan.input.path) !== session.currentPath) throw new Error("素材已切换");
    return editStages(join(app.getPath("userData"), "edit-stages"),media,revision,plan,target,name,cutGroup,undefined,clipId,inheritLegacy);
  });
  let checkpoint: { key: string; batches: Map<number, VerdictItem[]> } | undefined;

  ipcMain.handle("project:retain",(_e,paths:string[])=>{
    const keep=new Set(paths);releaseAnalysis(keep);
    for(const [path,item] of prepared)if(!keep.has(path)){
      if(session===item.owner)session=new MediaSession();
      prepared.delete(path);void item.payload.finally(()=>item.owner.dispose()).catch(()=>{});
    }
  });
  ipcMain.handle("session:activate",(_e,path:string,needThumbs:boolean)=>{
    const item=prepared.get(path);
    if(!item||item.key!==sourceKey(path))return null;
    session=item.owner;checkpoint=undefined;
    return {proxy:item.proxy,thumbs:needThumbs?item.thumbs:undefined};
  });
  ipcMain.handle("session:open",async (_e,path:string,warm=false)=>{
    const key=sourceKey(path);
    let item=prepared.get(path);
    if(!item||item.key!==key){
      if(item)item.owner.dispose();
      const owner=new MediaSession();
      const active=()=>session===owner&&!win.isDestroyed();
      const payload=owner.open(path,url=>{
        if(item)item.proxy=url;
        if(active())win.webContents.send("session:proxy-ready",url,path);
      },ratio=>{if(active())win.webContents.send("session:proxy-progress",ratio,path);},thumbs=>{
        if(item)item.thumbs=thumbs;
        if(active())win.webContents.send("session:thumbs-ready",thumbs,path);
      });
      item={key,owner,payload};prepared.set(path,item);
      payload.catch(()=>{if(prepared.get(path)===item)prepared.delete(path);owner.dispose();});
    }
    if(!warm){checkpoint=undefined;session=item.owner;}
    const source=await item.payload;
    return item.proxy?{...source,videoUrl:item.proxy,proxyPending:false}:source;
  });

  ipcMain.handle("session:export", async (_e, planJson: unknown, opts: {
    seamCurves?: [number,number][][];
    captionImages?: import("@roughcut/core").CaptionImage[];
    output?: string;
    audioOutput?: string;
    crf?: number;
    preset?: string;
    presenter?: PresenterLayout;
    writeReport?: boolean;
  }) => {
    const plan = normalizePlan(assertPlan(planJson));
    const result = await exportCut(plan, {
      seamCurves:opts.seamCurves, captionImages: opts.captionImages,
      presenter: opts.presenter,
      output: opts.output,
      audioOutput: opts.audioOutput,
      crf: opts.crf,
      preset: opts.preset,
      onProgress: (ratio) => {
        if (!win.isDestroyed()) win.webContents.send("export:progress", ratio);
      },
    });
    const report = buildReport(plan, result);
    let reportPath: string | null = null;
    if (opts.writeReport !== false) {
      const base = opts.output ?? opts.audioOutput;
      if (base) {
        reportPath = `${base}.report.json`;
        writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
      }
    }
    return { ...result, reportPath };
  });

  ipcMain.handle("plan:save", async (_e, planJson: unknown, defaultPath: string) => {
    const res = await dialog.showSaveDialog(win, {
      title: dialogLabel("保存剪辑计划"),
      defaultPath,
      filters: [{ name: dialogLabel("RoughCut 计划"), extensions: ["json"] }],
    });
    if (res.canceled || !res.filePath) return null;
    writeFileSync(res.filePath, JSON.stringify(planJson, null, 2), "utf8");
    return res.filePath;
  });

  ipcMain.handle("shell:reveal", (_e, path: string) => {
    shell.showItemInFolder(path);
  });

  ipcMain.handle("asr:available", (_e, override?: string) => whisperAvailable(override));

  ipcMain.handle(
    "asr:transcribe",
    async (
      _e,
      opts: {
        duration: number;
        sourceKeep?: [number,number][];
        whisperCli?: string;
        whisperModel?: string;
        language?: string;
      },
    ) => {
      const path = session.currentPath;
      if (!path) throw new Error("没有打开的媒体");
      const sessionId=session;
      const asr = await transcribeAudio(path, {
        phraseTiming: true, sourceKeep: opts.sourceKeep,
        binary: opts.whisperCli || undefined,
        model: opts.whisperModel || undefined,
        language: opts.language || "auto",
        onProgress: (ratio) => {
          if (!win.isDestroyed() && sessionId===session) win.webContents.send("asr:progress", ratio);
        },
      });
      return { engine: asr.engine, segments: (asr.alignedRows ?? timedWhisperRows(asr.segments, opts.duration)).map(row => row.end > opts.duration ? { ...row, timingUnavailable: true } : row) };
    },
  );

  // LLM review runs in main: the renderer's CSP blocks external API calls.
  function codexExecutable() {
    const bundled = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
    const name=process.platform==="win32"?"codex.exe":"codex";
    const candidates=process.env.ROUGHCUT_CODEX?[process.env.ROUGHCUT_CODEX]:[bundled,"/Applications/Codex.app/Contents/Resources/codex",...(process.env.PATH??"").split(delimiter).filter(Boolean).map(dir=>join(dir,name)), "/opt/homebrew/bin/codex","/usr/local/bin/codex"];
    return candidates.find(path=>{try{accessSync(path,constants.X_OK);return statSync(path).isFile();}catch{return false;}});

  }
  ipcMain.handle("asr:codex-available",()=>!!codexExecutable());
  ipcMain.handle("asr:proofread", (_event, path:string, rows:SpeechSegment[]) => {
    if (session.currentPath !== path) throw new Error("素材已切换");
    return proofread(rows,codexExecutable());
  });
  function desktopCodex(segments: SpeechSegment[], instructions?: string, sparse = false) {
    return codexReview(segments, { executable:codexExecutable(), instructions, sparse });
  }
  ipcMain.handle(
    "asr:llm-review",
    async (event, segments: SpeechSegment[], config: LlmConfig | "codex", plan: CutPlan, opts: TranscribeOptions, requestId: string, batch=false) => {
      const source = assertPlan(plan);
      const path = batch ? (source.confirmedStage?.original ?? source.input.path) : session.currentPath;
      if (!path || path !== (plan.confirmedStage?.original ?? plan.input.path)) throw new Error("素材已切换");
      const adjusted=source.transcript?.boundaries?.some(m=>m.accepted)||Object.keys(source.transcript?.cueEdits??{}).length;
      const captionContext=adjusted?"\n以下为当前保留字幕，仅用于理解断句。删除决定仍必须按原始段号及原音范围核对："+JSON.stringify(timelineCues(source).map(c=>[c.id,c.text])):"";
      const instructions = semanticPolicy + captionContext + "\n按提供的时间段作为最小编辑单元。跨段短语可连续标记，不能安全分开的保留。逐条返回 JSON 数组，每项含 id、verdict、reason。keep 表示保留，drop 表示候选删除，review 仅用于有明确删减价值但需试听的候选。keep 的 reason 返回空字符串；drop 和 review 用一句短语说明理由。";

      const current = () => !event.sender.isDestroyed();
      const report = (stage: string, done: number, total: number) => {
        if (!current()) throw new Error("素材或分析任务已切换");
        event.sender.send("asr:review-progress", requestId, stage, done, total);
      };
      if (config === "codex") {
        report("模型分析",0,1);
        const prompt = semanticPolicy + captionContext + '\n通读全文，已有时间段是最小编辑单元。只返回有明确删减价值的候选，其余默认保留。纯 JSON 对象 {"last":最后段号,"edits":[{"id":段号,"verdict":"drop或review","anchor":"逐字原文","reason":"简短原因"}]}。每个段号只输出一次。完整可删段用drop，需试听用review。';
        const verdicts = await desktopCodex(segments,prompt,true);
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
    },
  );

  ipcMain.handle("asr:test-llm", async (_e, config: LlmConfig | "codex") => {
    if (config !== "codex") return testReviewSettings(config);
    try {
      const verdicts = await desktopCodex(reviewTestSamples);
      return { ok: true, model: "Codex", samples: reviewTestSamples.map(sample => ({
        ...verdicts.find(v => v.id === sample.id)!, text: sample.text,
      })) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Codex 测试失败，请检查登录状态。" };
    }
  });

  ipcMain.handle("app:info", () => ({
    version: app.getVersion(),
    platform: process.platform,
  }));

  // --- smoke mode -----------------------------------------------------------
  if (SMOKE) {
    win.webContents.on("console-message", (details) => {
      console.log(`[renderer:${details.level}] ${details.message}`);
    });
    const timeout = setTimeout(() => void captureSmoke(win), SMOKE_REVIEW ? 240_000 : 25_000);
    ipcMain.handleOnce("smoke:done", async () => {
      clearTimeout(timeout);
      if (SMOKE_PLAY) {
        win.webContents.send("smoke:play");
        // Let playback spin up, then capture a burst across several seconds.
        setTimeout(() => void captureSeries(win, 8, 650), 900);
      } else {
        // Give the canvas one more frame to paint.
        setTimeout(() => void captureSmoke(win), 600);
      }
    });
    win.webContents.once("did-finish-load", () => {
      if (smokeVideo && !smokeVideo.startsWith("--")) {
        win.webContents.send("smoke:open", resolve(smokeVideo), SMOKE_REVIEW);
      } else {
        setTimeout(() => void captureSmoke(win), 2500);
      }
    });
  }
});

app.on("window-all-closed", () => {
  for(const item of prepared.values())item.owner.dispose();
  prepared.clear();session.dispose();
  app.quit();
});
