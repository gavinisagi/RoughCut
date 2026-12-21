import {adoptReviewed,analyzeBoth} from "../adopt-review";
import {recordEdit,timelineHistory,restoreEdit} from "../timeline-history";
import {t} from "../interface-language";
import {checkedModel,modelHealth} from "../model-health";
import {AiStatus,type Timing} from "./AiStatus";
import {spoken} from "../spoken-edit";
import {createPortal} from "react-dom";
import {project} from "../project";
import {sourceTime} from "../stage-time";
import { selectTranscriptRange } from "./transcript-selection";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { thumbAt, llmConfigOf, useStore } from "../store";
import { fmtTime } from "../util";

import policy from "../../../../../../docs/policies/semantic-edit-v1.md?raw";

import {captionText,mergeBoundary,withTranscript,type CutPlan} from "@roughcut/core/pure";

type Filter = "all" | "candidates";

type Stage = "transcript" | "proof" | "cuts";

function StageNav({stage,choose,transcribed,proofread}: {
  stage:Stage; choose:(next:Stage)=>void; transcribed:boolean; proofread:boolean;
}) {
  return <nav className="review-stages" aria-label={t("语义修剪阶段")}>
    {([["transcript",t("转录")],["proof",t("校对")],["cuts",t("审查")]] as const).map(([key,label])=>
      <button key={key} aria-pressed={stage===key} disabled={key==="proof" && !transcribed || key==="cuts" && !proofread}
        data-complete={key==="transcript"?transcribed:key==="proof"?proofread:false} onClick={()=>choose(key)}>{label}</button>)}
  </nav>;
}

const timings=new Map<string,Timing>();

const retries=new Map<string,{transcript:CutPlan["transcript"]; timing:Timing}>();

export function ReviewPanel({jointReview}:{jointReview?:ReactNode}={}) {
  const jointComplete=!!jointReview;
  const plan = useStore((s) => s.plan);
  const asrBusy = useStore((s) => s.asrBusy);
  const shortcut=spoken();
  const asrError = useStore((s) => s.asrError);
  const settings = useStore((s) => s.settings);
  modelHealth();
  const model=llmConfigOf(settings);
  const [stage,setStage]=useState<Stage>(jointComplete || plan?.transcript?.reviewedBy || plan?.transcript?.proofread ? "cuts" : plan?.transcript && model ? "proof" : "transcript");
  useEffect(()=>{if(jointComplete)setStage("cuts");},[jointComplete]);
  const [probe,setProbe]=useState("");
  const [checking,setChecking]=useState(false);
  const [running,setRunning]=useState(false);
  const [whisperOk,setWhisperOk]=useState<boolean|null>(null);
  useEffect(()=>{
    let live=true;
    void window.roughcut.asrAvailable(settings.whisperCli||undefined).then(ok=>{if(live)setWhisperOk(ok);});
    return ()=>{live=false;};
  },[settings.whisperCli]);
  const control=useRef<AbortController|null>(null);
  const clipId=project(s=>s.selected);
  useEffect(()=>()=>{if(control.current){
    control.current.abort();control.current=null;
    useStore.setState({asrBusy:null,reviewProgress:undefined});
  }},[clipId]);
  useEffect(()=>{setRunning(false);setChecking(false);setStopped(false);setAutoPhase(undefined);setReceipt(undefined);},[clipId]);
  const [stopped,setStopped]=useState(false);
  function cancel(){
    control.current?.abort();
    control.current=null;
    setStopped(true);setAutoPhase(undefined);
    setRunning(false);
    setChecking(false);
    useStore.setState({asrBusy:null,reviewProgress:undefined});
  }
  const [autoPhase,setAutoPhase]=useState<"combine"|"organize">();
  const [receipt,setReceipt]=useState<Awaited<ReturnType<typeof adoptReviewed>>>();
  const lastEdit=timelineHistory(h=>h.undo.at(-1));
  const owner=project(s=>s.captionChanges);
  const accepted=receipt&&receipt.plan===plan&&receipt.summary.owner===owner?receipt:undefined;
  async function run(reanalyze=false,adopt=false){
    if(running||asrBusy||shortcut.busy)return;
    const id=project.getState().selected;
    const controller=new AbortController();
    control.current=controller;
    setStopped(false);setReceipt(undefined);
    const started=performance.now();
    const saved=id && asrError ? retries.get(id) : undefined;
    const prior=saved && saved.transcript===plan?.transcript ? saved.timing : undefined;
    const stages:Record<string,number>={...prior?.stages};
    const elapsed=()=>({total:(prior?.total??0)+performance.now()-started,stages});
    const timed=async(label:string, action:()=>Promise<void>)=>{
      const start=performance.now();
      try{await action();}finally{stages[label]=(stages[label]??0)+performance.now()-start;}
    };
    const current=()=>!controller.signal.aborted && project.getState().selected===id;
    const complete=()=>{if(id && current()){timings.set(id,elapsed());retries.delete(id);}};
    const state=useStore.getState;
    useStore.setState({asrError:null});
    setRunning(true);
    try{
      if(model){
        setStage(plan?.transcript?.proofread?"cuts":"proof");
        setChecking(true);
        // Proofreading always uses Codex, even when semantic review uses HTTP.
        const checks = !plan?.transcript?.proofread && model!=="codex" ? ["codex" as const, model] : [model];
        await timed(t("预检"),async()=>{for(const config of checks){
          setProbe(t("正在测试 ")+(config==="codex"?"Codex":config.model)+t(" 连接…"));
          const result=await checkedModel(config);
          if(!current())return;
          if(!result.ok)throw Error(result.message);
        }
        });
        if(!current())return;
        setChecking(false);
      }
      if(!state().plan?.transcript){setStage("transcript");await timed(t("转录"),()=>state().runTranscribe(controller.signal));}
      if(!current()||!state().plan?.transcript||state().asrError)return;
      if(!model&&!adopt){complete();return;}
      const tr=state().plan!.transcript!;
      if(adopt&&model==="codex"&&!tr.proofread&&!tr.reviewedBy&&!tr.cueEdits&&!tr.boundaries?.length&&
         !tr.segments.some(s=>s.captionParts||s.captionFixes?.length)){
        setAutoPhase("combine");useStore.setState({asrBusy:"review"});
        await timed(t("校对与审查"),()=>analyzeBoth(controller.signal));
        if(!current())return;
        useStore.setState({asrBusy:null});setAutoPhase(undefined);
      }
      if(!state().plan?.transcript?.proofread){setStage("proof");await timed(t("校对"),()=>state().runProofread(controller.signal));}
      if(!current()||!state().plan?.transcript?.proofread||state().asrError)return;
      setStage("cuts");
      if(reanalyze||!state().plan?.transcript?.reviewedBy)await timed(t("审查"),()=>state().runReview(controller.signal));
      if(current()&&!state().asrError&&state().plan?.transcript?.reviewedBy){
        if(adopt){
          setAutoPhase("organize");useStore.setState({asrBusy:"review"});
          await timed(t("字幕重组"),async()=>{
            const result=await adoptReviewed(controller.signal);
            if(current())setReceipt(result);
          });
        }
        complete();
      }
    }catch(error){
      if(current())useStore.setState({asrError:(adopt?"":"模型预检失败 · ")+(error instanceof Error?error.message:String(error))});
    }finally{if(id && current() && state().asrError)retries.set(id,{transcript:state().plan?.transcript,timing:elapsed()});
      if(control.current===controller){control.current=null;setChecking(false);setRunning(false);setAutoPhase(undefined);useStore.setState({asrBusy:null});}}
  }
  const done=!!plan?.transcript&&(jointComplete||!model||!!plan.transcript.reviewedBy);
  const failedStep=asrError?.startsWith("模型预检失败")?t("预检"):stage==="cuts"?t("审查"):stage==="proof"?t("校对"):t("转录");
  const phase=checking?"preflight":autoPhase??asrBusy??(asrError?"failure":done?"complete":"ready");
  const timing=timings.get(clipId??"")??(clipId&&(jointComplete||shortcut.scope===JSON.stringify([clipId]))&&shortcut.label.startsWith("已完成")?
    {total:Object.values(shortcut.times).reduce((a,b)=>a+b,0),stages:shortcut.times}:undefined);
  const transcript=plan?.transcript;
  return <div className="fine-inspector">
    <AiStatus phase={phase} count={1} error={asrError?.replace(/^模型预检失败 · |^Error: /,"")} failedStep={failedStep}
      retained={transcript?.proofread?t("转录与校对已保留"):transcript?t("转录已保留"):undefined}
      timing={timing} preflight={probe} example={asrBusy==="proofread"||asrBusy==="review"?transcript?.segments.find(s=>!s.dropped)?.text??undefined:undefined}
      model={!!model} stopped={stopped} disabled={running||shortcut.busy||(!transcript&&whisperOk===false)} start={()=>void run()} cancel={cancel}/>
    {!jointComplete&&!running&&!asrBusy&&!shortcut.busy&&(model||transcript?.reviewedBy)&&
      <section className="accept-ai">
        {accepted?<><strong>{t("校对")} {accepted.fixes} · {t("剪除")} {accepted.cuts}{accepted.skipped>0&&(" · "+t("已保留")+" "+accepted.skipped)}</strong>
          <small>{t(accepted.summary.message)} · {accepted.summary.before} → {accepted.summary.after}{t(" 条字幕")}</small>
          {accepted.edit&&lastEdit===accepted.edit&&<button className="btn small" onClick={()=>void restoreEdit(false)}>{t("撤销本次采纳")}</button>}
        </>:<><button className="btn" disabled={!transcript&&whisperOk===false} onClick={()=>void run(false,true)}>{t("一键采纳并整理")}</button>
          <small>{t("采纳校对和剪切，含待试听建议，可撤销")}</small></>}
      </section>}
    {phase==="ready"&&whisperOk===false&&!transcript&&<small>{t("请在模型设置中选择本地 Whisper。")}</small>}
    {phase==="complete"&&transcript&&<SegmentReview key={plan!.input.path} stage={stage} setStage={setStage} run={()=>void run(true)} locked={running} autoAccepted={!!accepted} configured={!!model} jointReview={jointReview}/>}
  </div>;
}

function fmtClock(sec: number): string {
  const ms = Math.round(sec * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

function CandidateImage({time}:{time:number}){
  const thumbnail=useStore(s=>thumbAt(s.thumbs,time));
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const el=canvas.current;if(!el||!thumbnail)return;
    el.width=thumbnail.width;el.height=thumbnail.height;el.getContext("2d")?.drawImage(thumbnail,0,0);
  },[thumbnail]);
  return thumbnail?<canvas ref={canvas} aria-hidden="true"/>:<span>{t("试听")}</span>;
}

function SegmentReview({stage,setStage,run,locked,configured,jointReview,autoAccepted}:{autoAccepted:boolean;stage:Stage;setStage:(value:Stage)=>void;run:()=>void;locked:boolean;configured:boolean;jointReview?:ReactNode}) {
  const plan = useStore((s) => s.plan);
  const asrBusy = useStore((s) => s.asrBusy);
  const asrError = useStore((s) => s.asrError);
  const settings = useStore((s) => s.settings);
  const playhead = useStore((s) => s.playhead);
  const playMode = useStore((s) => s.playMode);
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);

  const toggleSegmentDropped = useStore((s) => s.toggleSegmentDropped);

  const playSegment = useStore((s) => s.playSegment);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  const progress = useStore(s => s.reviewProgress);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (asrBusy !== "review") return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [asrBusy]);
  const filter:Filter = "candidates";
  const [detailHost,setDetailHost]=useState<HTMLElement|null>(null);
  const [wide,setWide]=useState(false);
  const [inspect,setInspect]=useState(false);
  useEffect(()=>{
    if(!detailHost?.parentElement)return;
    const observer=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=580));
    observer.observe(detailHost.parentElement);
    return ()=>observer.disconnect();
  },[detailHost]);
  const listRef = useRef<HTMLDivElement>(null);
  const transcript = plan!.transcript!;
  const llm = llmConfigOf(settings);
  const range=plan?.sourceRange;
  const segments = range ? transcript.segments.filter(s=>s.start<range[1] && s.end>range[0]) : transcript.segments;
  const candidates = segments.filter(s => s.dropped || s.verdict === "drop" || s.verdict === "review");
  const eligible = candidates.filter(s => !s.timingUnavailable && s.end > s.start &&
    (!s.alignment || s.alignment === "两路一致" || s.dropped));

  const applied = candidates.filter(s => s.dropped);

  const active = stage==="cuts" && !transcript.proofread && !jointReview ? "proof" : stage;
  const listKey = active==="cuts" ? "cuts-"+filter : active;
  const positions = useRef(new Map<string,number>());
  useLayoutEffect(()=>{
    const list=listRef.current;
    if (list) list.scrollTop=positions.current.get(listKey) ?? 0;
  },[listKey]);
  const visible = active==="transcript" ? segments : candidates;
  const count = segments.reduce((n,s)=>n+(s.captionFixes?.length ?? 0),0);

  const pendingFixes = segments.reduce((n,s)=>n+(s.captionFixes?.filter(f=>!f.accepted&&!f.skippedByUser).length ?? 0),0);
  const recommendedCuts = eligible.filter(s=>!s.dropped);
  const [confirmation,setConfirmation]=useState<CutPlan|null>(null);
  const [undo,setUndo]=useState<{before:CutPlan;after:CutPlan;count:number}|null>(null);
  const cuts=recommendedCuts.filter(s=>s.verdict==="drop"&&!s.restoredByUser);
  const pendingBoundaries=(transcript.boundaries??[]).filter(m=>!m.accepted&&segments.some(s=>s.id===m.previous)&&segments.some(s=>s.id===m.next));
  const acceptText=(s:typeof segments[number])=>({...s,captionFixes:s.captionFixes?.map(f=>f.skippedByUser?f:{...f,accepted:true})});
  const ready=new Map<typeof pendingBoundaries[number],number>();
  for(const boundary of pendingBoundaries){
    const index=segments.findIndex(s=>s.id===boundary.next),row=segments[index],left=segments[index-1];
    if(!row||left?.id!==boundary.previous||row.dropped||left.dropped)continue;
    const at=mergeBoundary(acceptText(row),boundary.prefix);
    if(at!==undefined&&at>row.start&&at<=row.end&&plan!.keepSegments.some(([a,b])=>left.end>a&&row.start>=a&&at<=b))ready.set(boundary,at);
  }
  const proofCount=pendingFixes+ready.size,unresolved=pendingBoundaries.length-ready.size;
  const total=proofCount+cuts.length;
  function adopted(includeCuts=true){
    const ids=new Set(segments.map(s=>s.id)),cutIds=new Set(includeCuts?cuts.map(s=>s.id):[]);
    const nextTranscript={...transcript,boundaries:transcript.boundaries?.map(m=>ready.has(m)?{...m,accepted:true,at:ready.get(m)}:m),
      segments:transcript.segments.map(s=>ids.has(s.id)?{...acceptText(s),dropped:s.dropped||cutIds.has(s.id)}:s)};
    return cutIds.size?withTranscript(plan!,nextTranscript):{...plan!,transcript:nextTranscript};
  }
  function applyAll(includeCuts=true){
    if(useStore.getState().plan!==plan||!(includeCuts?total:proofCount))return;
    const after=adopted(includeCuts);
    setUndo({before:plan!,after,count:includeCuts?total:proofCount});setConfirmation(null);
    useStore.setState({plan:after});
    recordEdit({valid:redo=>useStore.getState().plan===(redo?plan:after),
      apply:redo=>useStore.setState({plan:redo?after:plan})});
  }
  const playingId =
    playMode !== "idle"
      ? segments.find((s) => !s.timingUnavailable && playhead >= s.start && playhead < s.end)?.id ?? null
      : null;

  // Keep the playing row in view while auditioning.
  useEffect(() => {
    if (playingId === null || active==="proof") return;
    listRef.current
      ?.querySelector(`[data-seg="${playingId}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [playingId]);

  return (
    <div className="review-panel">
      {transcript.reviewedBy&&!autoAccepted&&!locked&&!jointReview&&<section className="adopt-summary" aria-label={t("全部建议")}>
        {unresolved>0&&<small>{unresolved}{t(" 处归并待手动确认")}</small>}
        {undo?.after===plan&&undo?<><span>{t("已采纳 ")}{undo.count}{t(" 项")}</span><button className="btn small" onClick={()=>{useStore.setState({plan:undo.before});setUndo(null);}}>{t("撤销本次采纳")}</button></>:
          confirmation===plan&&plan?<><span>{t("修正 ")}{proofCount}{t(" 处字幕，剪除 ")}{cuts.length}{t(" 段，共缩短 ")}{Math.max(0,plan.stats.outputDuration-adopted().stats.outputDuration).toFixed(1)}{t(" 秒")}</span><button className="btn small" onClick={()=>setConfirmation(null)}>{t("取消")}</button><button className="btn small primary" onClick={()=>applyAll()}>{t("确认采纳")}</button></>:
          <><span>{total?((proofCount) + t(" 处字幕校对 · ") + (cuts.length) + t(" 处建议剪除")):unresolved?t("待手动确认"):t("无待采纳建议")}</span>{total>0&&<button className="btn small primary" onClick={()=>cuts.length?setConfirmation(plan!):applyAll()}>{t("采纳全部 ")}{total}{t(" 项")}</button>}</>}
      </section>}
      <details className="ai-details"><summary>{t("查看详情")}</summary>
      {(configured||transcript.proofread||jointReview)&&<StageNav stage={active} choose={value=>{if(!locked&&!asrError)setStage(value)}} transcribed proofread={!!transcript.proofread||!!jointReview}/>}
      <div hidden={active!=="proof"} className="proof-pane">
        <header className="proof-heading"><strong>{t("字幕校对")}</strong><span>{transcript.proofread ? (count+(transcript.boundaries?.length??0))+t(" 处建议") : segments.length+t(" 段转录")}</span>{transcript.proofread && <button className="btn small primary bulk-adopt" title={t("采用当前片段所有待处理的文字修正，含待确认项")} disabled={!proofCount || !!asrBusy} onClick={()=>applyAll(false)}>{proofCount?(t("一键采纳（") + (proofCount) + "）"):unresolved?t("待手动确认"):count||transcript.boundaries?.length?t("已全部采纳"):t("暂无文字修正")}</button>}</header>
        {!transcript.proofread ? <button className="btn primary wide" disabled={locked||!!asrBusy} onClick={run}>{asrBusy==="proofread" ? t("正在核对全文…") : t("检查语音歧义")}</button> :
          <div className="proof-list">{!count && !transcript.boundaries?.length && <p className="param-note">{t("校对完成，没有修改建议。")}</p>}
          {transcript.boundaries?.map(m=>{
            const left=segments.find(s=>s.id===m.previous),right=segments.find(s=>s.id===m.next);
            if(!left||!right)return null;
            const exact=mergeBoundary(right,m.prefix);
            const at=exact??(m.accepted?m.at:playhead);
            const valid=at!==undefined && at>right.start && (exact!==undefined||at<right.end) && at<=right.end && captionText(right).startsWith(m.prefix);
            return <article className="proof-row" key={"boundary-"+m.next}><strong>{t("将“")}{m.prefix}{t("”归入上一句")}</strong>
              <button className="btn small" onClick={()=>playSegment(right.id)}>{t("试听原句")}</button>
              {exact===undefined&&<small>{t("试听后在主轨定位到句尾，使用播放头确认断句。")}</small>}
              <button className="btn small" disabled={!!asrBusy||(!valid&&!m.accepted)} onClick={()=>{
                const current=useStore.getState().plan;
                if(current?.transcript!==transcript)return;
                useStore.setState({plan:{...current,transcript:{...transcript,boundaries:transcript.boundaries!.map(item=>item===m?{...m,at,accepted:!m.accepted}:item)}}});
              }}>{m.accepted?t("撤销归并"):t("确认断句")}</button></article>;
          })}
          {segments.flatMap(s=>(s.captionFixes ?? []).map(f=><article key={s.id+"-"+f.start} className="proof-row">
            <div className="proof-diff"><span>{f.original}</span><span aria-label={t("改为")}>→</span><strong>{f.replacement}</strong></div>
            <div className="proof-actions"><button className="btn small" disabled={s.timingUnavailable} onClick={()=>playSegment(s.id)}>{t("试听 ")}{fmtTime(s.start)}</button>
            <span>{f.accepted ? t("已采用") : t("未采用")}{f.uncertain && t(" · 待确认")}</span>
            <button className="btn small" disabled={!!asrBusy} onClick={()=>useStore.getState().toggleFix(s.id,f.start)}>{f.accepted ? t("撤销修改") : t("采用修改")}</button></div>
            <details><summary>{t("判断依据")}</summary><p>{f.reason}</p></details>
          </article>))}</div>}
      </div>
      {jointReview&&<div hidden={active!=="cuts"}>{jointReview}</div>}
      {active==="cuts" && !jointReview && <div className="panel review-toolbar">
        <details className="analysis-options" open={transcript.reviewedBy ? undefined : true}><summary>{t("分析设置与重试")}</summary><div className="semantic-heading"><h3>{t("语义审查")}</h3><span>{llm === "codex" ? "Codex" : llm?.model || t("尚未配置模型")}</span></div>
        <details><summary>{policy.split("\n")[0].replace(/^# /,"")}</summary><div style={{whiteSpace:"pre-wrap",maxHeight:180,overflowY:"auto"}}>{policy.split("\n").slice(1).join("\n").trim().replace(/^## /gm,"")}</div></details>
        {asrBusy === "review" && progress && <p role="status">{t(progress.stage)}{t(" · 已完成 ")}{progress.done}/{progress.total} {progress.stage === "模型分析" ? t("批") : t("处")}{t(" · 本步已用 ")}{Math.max(0,Math.floor((now-progress.since)/1000))}{t(" 秒")}</p>}
        <button className={transcript.reviewedBy ? "btn small rerun-review" : "btn primary wide"} disabled={locked||!!asrBusy || !segments.length || !transcript.proofread}
          onClick={() => llm ? run() : setSettingsOpen(true)}>
          {asrBusy === "review" ? t("正在分析并复核切口…") : !llm ? t("配置语义分析模型") : asrError ? t("重试语义分析") : transcript.reviewedBy ? t("重新分析") : t("开始语义分析")}
        </button>
        </details>
        {transcript.reviewedBy && <>
          <header className="adoption-head"><div><strong>{t("审查结果")}</strong><small>{candidates.length}{t(" 处候选 · 已采纳 ")}{applied.length}{t(" 处")}</small></div>
            <button className="btn primary" disabled={!recommendedCuts.length||!!asrBusy} onClick={()=>useStore.getState().setCandidatesDropped(recommendedCuts.map(s=>s.id),true)}>{recommendedCuts.length?t("采纳剪辑建议（")+recommendedCuts.length+"）":t("无可批量采纳项")}</button></header>
          <button className="btn small inspect-toggle" aria-expanded={inspect} onClick={()=>setInspect(v=>!v)}>{inspect?t("收起候选"):t("逐条查看")}（{candidates.length}）</button>
          {candidates.length>eligible.length && <small className="param-note">{candidates.length-eligible.length}{t(" 处需单独核对切点")}</small>}
        </>}
      </div>}
      {active==="transcript" && <div className="review-meta-row">{t("Whisper · 已转录 ")}{segments.length}{t(" 段")}</div>}
      <div className={"candidate-layout"+(wide && active==="cuts" && inspect?" wide":"")} hidden={active==="proof" || active==="cuts" && (!!jointReview || !transcript.reviewedBy || !inspect)}>
      <div hidden={active==="proof" || active==="cuts" && !transcript.reviewedBy} className="segment-list" ref={listRef} onScroll={e=>{if(active!=="proof") positions.current.set(listKey,e.currentTarget.scrollTop)}} onMouseUp={() => selectTranscriptRange(segments)}>
        {visible.map((seg) => {
          const empty = !seg.text;
          const recommended = seg.verdict === "drop" && !seg.dropped;
          const expanded = selectedSegmentId === seg.id && !empty;
          const cls = [
            "seg-row",
            empty ? "empty" : "",
            recommended ? "recommended" : "",
            seg.dropped ? "dropped" : "",
            playingId === seg.id ? "playing" : "",
            expanded ? "expanded" : "",
          ]
            .filter(Boolean)
            .join(" ");
          const detail = expanded ? (
                <div className="seg-detail" onClick={(e) => e.stopPropagation()}>
                  <strong>{captionText(seg)}</strong>
                  <p className="seg-reason">{seg.dropped ? t("已采用 · 取消勾选可恢复") : seg.verdict === "drop" ? t("已核验 · 可采用") : seg.verdict === "review" ? t("待试听 · 默认保留") : t("保留")}</p>
                  {(seg.verdict === "drop" || seg.verdict === "review") && <p className="seg-reason">{t(" 前文：")}{segments[segments.indexOf(seg)-1]?.text || t("片头")}<br/>{t(" 后文：")}{segments[segments.indexOf(seg)+1]?.text || t("片尾")}
                  </p>}
                  {seg.alignment && <p className="seg-reason">{t(seg.alignment)}{seg.paraStart != null && seg.paraEnd != null && ` · Paraformer ${fmtClock(seg.paraStart)}–${fmtClock(seg.paraEnd)}`}</p>}
                  {!seg.timingUnavailable && <button className="btn small" onClick={() => playSegment(seg.id, true)}>{t("试听删后接缝")}</button>}
                  {seg.dropped && <button className="btn small" onClick={() => playSegment(seg.id)}>{t("对照原音")}</button>}
                  {seg.reason && <p className="seg-reason">AI：{seg.reason}</p>}
                  {!seg.timingUnavailable && <div className="seg-detail-meta mono">
                    {fmtClock(seg.start)} – {fmtClock(seg.end)} · {(seg.end - seg.start).toFixed(1)}s
                  </div>}
                </div>) : null;
          return (
            <div
              key={seg.id}
              data-seg={seg.id}
              className={cls}
              title={expanded ? undefined : t("点击试听并展开")}
              onClick={() => { if (!window.getSelection()?.toString()) playSegment(seg.id, seg.dropped); }}
            >
              {active==="cuts"&&filter==="candidates"&&<button className="candidate-thumb" aria-label={t("预览候选")} disabled={seg.timingUnavailable} onClick={e=>{e.stopPropagation();playSegment(seg.id,seg.dropped);}}><CandidateImage time={plan?.confirmedStage?sourceTime(plan.confirmedStage.sourceKeep,seg.start):seg.start}/></button>}
              <div className="seg-line">
                <input
                  type="checkbox"
                  disabled={!!asrBusy || seg.timingUnavailable || (!!seg.alignment && !seg.dropped && selectedSegmentId !== seg.id)}
                  checked={seg.dropped}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSegmentDropped(seg.id)}
                  title={seg.dropped ? t("恢复此段") : t("删除此段")}
                />
                <span className="seg-idx mono">{seg.id}</span>
                <span tabIndex={0} data-exact={seg.timingUnavailable ? t("时间不可用") : fmtClock(seg.start) + " – " + fmtClock(seg.end)} className="seg-time mono" title={fmtClock(seg.start) + "–" + fmtClock(seg.end)}>{seg.timingUnavailable ? t("时间不可用") : fmtTime(seg.start) + " – " + fmtTime(seg.end)}</span>
                <span className="seg-text">{captionText(seg) || t("无文本")}</span>
                <button
                  className="seg-play"
                  disabled={seg.timingUnavailable}
                  title={seg.dropped ? t("试听剪后接缝") : t("试听原音")}
                  onClick={(e) => {
                    e.stopPropagation();
                    playSegment(seg.id, seg.dropped);
                  }}
                >
                  ▶
                </button>
              </div>
              {active==="cuts" && (seg.verdict==="review"||seg.verdict==="drop"||seg.dropped) && <div className="decision-row"><span>{seg.reason||t("待试听")} · {(seg.end-seg.start).toFixed(2)}{t(" 秒")}</span><button className="btn small" disabled={!!asrBusy||seg.timingUnavailable||!!seg.alignment&&!seg.dropped&&!expanded} onClick={e=>{e.stopPropagation();toggleSegmentDropped(seg.id);}}>{seg.dropped?t("恢复"):t("采纳")}</button></div>}
              {expanded && (wide && active==="cuts" && detailHost ? createPortal(detail,detailHost) : detail)}
            </div>
          );
        })}
        {visible.length === 0 && <p className="seg-empty-hint">{t("当前筛选下没有段落")}</p>}
      </div>


      <aside className="candidate-detail" ref={setDetailHost}>{wide && active==="cuts" && !visible.some(s=>s.id===selectedSegmentId) && t("选择一处候选查看原话与理由")}</aside></div>
      {!llm && (
        <button className="btn small settings-link" onClick={() => setSettingsOpen(true)}>{t(" 语义模型设置… ")}</button>
      )}
      </details>
    </div>
  );
}
