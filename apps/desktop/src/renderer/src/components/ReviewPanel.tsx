import {createPortal} from "react-dom";
import {project} from "../project";
import {sourceTime} from "../stage-time";
import { selectTranscriptRange } from "./transcript-selection";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { thumbAt, llmConfigOf, useStore } from "../store";
import { fmtTime } from "../util";

import policy from "../../../../../../docs/policies/semantic-edit-v1.md?raw";

import {captionText,mergeBoundary} from "@roughcut/core/pure";

type Filter = "all" | "candidates";

type Stage = "transcript" | "proof" | "cuts";

function StageNav({stage,choose,transcribed,proofread}: {
  stage:Stage; choose:(next:Stage)=>void; transcribed:boolean; proofread:boolean;
}) {
  return <nav className="review-stages" aria-label="语义修剪阶段">
    {([["transcript","转录"],["proof","校对"],["cuts","审查"]] as const).map(([key,label])=>
      <button key={key} aria-pressed={stage===key} disabled={key==="proof" && !transcribed || key==="cuts" && !proofread}
        data-complete={key==="transcript"?transcribed:key==="proof"?proofread:false} onClick={()=>choose(key)}>{label}</button>)}
  </nav>;
}

export function ReviewPanel() {
  const plan = useStore((s) => s.plan);
  const asrBusy = useStore((s) => s.asrBusy);
  const asrProgress = useStore((s) => s.asrProgress);
  const asrError = useStore((s) => s.asrError);
  const settings = useStore((s) => s.settings);
  const setSettingsOpen=useStore(s=>s.setSettingsOpen);
  const model=llmConfigOf(settings);
  const [stage,setStage]=useState<Stage>(plan?.transcript?.reviewedBy || plan?.transcript?.proofread ? "cuts" : plan?.transcript && model ? "proof" : "transcript");
  const [checking,setChecking]=useState(false);
  const [running,setRunning]=useState(false);
  const [whisperOk,setWhisperOk]=useState<boolean|null>(null);
  useEffect(()=>{
    let live=true;
    void window.roughcut.asrAvailable(settings.whisperCli||undefined).then(ok=>{if(live)setWhisperOk(ok);});
    return ()=>{live=false;};
  },[settings.whisperCli]);
  async function run(reanalyze=false){
    if(running||asrBusy)return;
    const id=project.getState().selected;
    const current=()=>project.getState().selected===id;
    const state=useStore.getState;
    useStore.setState({asrError:null});
    setRunning(true);
    try{
      if(model){
        setStage(plan?.transcript?.proofread?"cuts":"proof");
        setChecking(true);
        // Proofreading always uses Codex, even when semantic review uses HTTP.
        const checks = !plan?.transcript?.proofread && model!=="codex" ? ["codex" as const, model] : [model];
        for(const config of checks){
          const result=await window.roughcut.testLlm(config);
          if(!current())return;
          if(!result.ok)throw Error(result.message);
        }
        setChecking(false);
      }
      if(!state().plan?.transcript){setStage("transcript");await state().runTranscribe();}
      if(!current()||!state().plan?.transcript||state().asrError||!model)return;
      if(!state().plan?.transcript?.proofread){setStage("proof");await state().runProofread();}
      if(!current()||!state().plan?.transcript?.proofread||state().asrError)return;
      setStage("cuts");
      if(reanalyze||!state().plan?.transcript?.reviewedBy)await state().runReview();
    }catch(error){
      if(current())useStore.setState({asrError:"模型预检失败 · "+(error instanceof Error?error.message:String(error))});
    }finally{setChecking(false);setRunning(false);}
  }
  const done=!!plan?.transcript&&(!model||!!plan.transcript.reviewedBy);
  const reviewProgress=useStore(s=>s.reviewProgress);
  const phase=checking?"预检":asrBusy==="transcribe"?"转录":asrBusy==="proofread"?"校对":asrBusy==="review"?"审查":null;
  const [seconds,setSeconds]=useState(0);
  useEffect(()=>{
    setSeconds(0);
    if(!phase)return;
    const start=Date.now();
    const timer=window.setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>window.clearInterval(timer);
  },[phase]);
  const percent=phase==="转录" && asrProgress>0 ? Math.min(100,Math.round(asrProgress*100))
    : phase==="审查" && reviewProgress && reviewProgress.total>0 && reviewProgress.done>0
      ? Math.min(100,Math.round(100*reviewProgress.done/reviewProgress.total)) : undefined;
  const status=phase==="审查" && reviewProgress ? `${reviewProgress.stage} ${reviewProgress.done}/${reviewProgress.total}`
    : `正在${phase}${percent!==undefined?" "+percent+"%":""}`;
  return <div className="fine-inspector">
    <section className="pipeline-card" data-done={done&&!phase}><header><h3>AI 剪辑</h3><button className="btn small" disabled={running} onClick={()=>setSettingsOpen(true)}>模型设置</button></header>
      {!model&&<p>本次仅生成字幕。配置模型后，可校对字幕并审查重复表达。</p>}
      {asrError&&<div role="alert" className="pipeline-failure"><strong>{asrError.startsWith("模型预检失败")?"模型预检":stage==="cuts"?"语义审查":stage==="proof"?"字幕校对":"转录"}失败</strong><span>{asrError.replace(/^模型预检失败 · |^Error: /,"")}</span></div>}
      <button className="btn primary wide pipeline-run" disabled={(done&&!asrError)||running||!!asrBusy||(!plan?.transcript&&whisperOk===false)} onClick={()=>void run()}>
        {phase && <span className="pipeline-meter" role="progressbar" aria-label={phase+"进度"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <i className={percent===undefined?"sweeping":undefined} style={percent===undefined?undefined:{width:percent+"%"}}/>
        </span>}
        <span className="pipeline-label">{phase?`${status} · ${seconds} 秒`:asrError?"从未完成步骤重试":done?"已完成":model?"开始 AI 剪辑":"仅生成转录"}</span>
      </button>
      {whisperOk===false&&!plan?.transcript&&<p>请在模型设置中选择本地 Whisper。</p>}

    </section>
    {plan?.transcript&&<SegmentReview key={plan.input.path} stage={stage} setStage={setStage} run={()=>void run(true)} locked={running} configured={!!model}/>}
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
  return thumbnail?<canvas ref={canvas} aria-hidden="true"/>:<span>试听</span>;
}

function SegmentReview({stage,setStage,run,locked,configured}:{stage:Stage;setStage:(value:Stage)=>void;run:()=>void;locked:boolean;configured:boolean}) {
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

  const active = stage==="cuts" && !transcript.proofread ? "proof" : stage;
  const listKey = active==="cuts" ? "cuts-"+filter : active;
  const positions = useRef(new Map<string,number>());
  useLayoutEffect(()=>{
    const list=listRef.current;
    if (list) list.scrollTop=positions.current.get(listKey) ?? 0;
  },[listKey]);
  const visible = active==="transcript" ? segments : candidates;
  const count = segments.reduce((n,s)=>n+(s.captionFixes?.length ?? 0),0);

  const pendingFixes = segments.reduce((n,s)=>n+(s.captionFixes?.filter(f=>!f.accepted).length ?? 0),0);
  const recommendedCuts = eligible.filter(s=>!s.dropped);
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
      {(configured||transcript.proofread)&&<StageNav stage={active} choose={value=>{if(!locked&&!asrError)setStage(value)}} transcribed proofread={!!transcript.proofread}/>}
      <div hidden={active!=="proof"} className="proof-pane">
        <header className="proof-heading"><strong>字幕校对</strong><span>{transcript.proofread ? count+" 处建议" : segments.length+" 段转录"}</span>{transcript.proofread && <button className="btn small primary bulk-adopt" title="采用当前片段所有待处理的文字修正，含待确认项" disabled={!pendingFixes || !!asrBusy} onClick={()=>useStore.getState().acceptCaptionFixes(segments.map(s=>s.id))}>{pendingFixes?`一键采纳（${pendingFixes}）`:count?"已全部采纳":"暂无文字修正"}</button>}</header>
        {!transcript.proofread ? <button className="btn primary wide" disabled={locked||!!asrBusy} onClick={run}>{asrBusy==="proofread" ? "正在核对全文…" : "检查语音歧义"}</button> :
          <div className="proof-list">{!count && !transcript.boundaries?.length && <p className="param-note">校对完成，没有修改建议。</p>}
          {transcript.boundaries?.map(m=>{
            const left=segments.find(s=>s.id===m.previous),right=segments.find(s=>s.id===m.next);
            if(!left||!right)return null;
            const exact=mergeBoundary(right,m.prefix);
            const at=exact??(m.accepted?m.at:playhead);
            const valid=at!==undefined && at>right.start && (exact!==undefined||at<right.end) && at<=right.end && captionText(right).startsWith(m.prefix);
            return <article className="proof-row" key={"boundary-"+m.next}><strong>将“{m.prefix}”归入上一句</strong>
              <button className="btn small" onClick={()=>playSegment(right.id)}>试听原句</button>
              {exact===undefined&&<small>试听后在主轨定位到句尾，使用播放头确认断句。</small>}
              <button className="btn small" disabled={!!asrBusy||(!valid&&!m.accepted)} onClick={()=>{
                const current=useStore.getState().plan;
                if(current?.transcript!==transcript)return;
                useStore.setState({plan:{...current,transcript:{...transcript,boundaries:transcript.boundaries!.map(item=>item===m?{...m,at,accepted:!m.accepted}:item)}}});
              }}>{m.accepted?"撤销归并":"确认断句"}</button></article>;
          })}
          {segments.flatMap(s=>(s.captionFixes ?? []).map(f=><article key={s.id+"-"+f.start} className="proof-row">
            <div className="proof-diff"><span>{f.original}</span><span aria-label="改为">→</span><strong>{f.replacement}</strong></div>
            <div className="proof-actions"><button className="btn small" disabled={s.timingUnavailable} onClick={()=>playSegment(s.id)}>试听 {fmtTime(s.start)}</button>
            <span>{f.accepted ? "已采用" : "未采用"}{f.uncertain && " · 待确认"}</span>
            <button className="btn small" disabled={!!asrBusy} onClick={()=>useStore.getState().toggleFix(s.id,f.start)}>{f.accepted ? "撤销修改" : "采用修改"}</button></div>
            <details><summary>判断依据</summary><p>{f.reason}</p></details>
          </article>))}</div>}
      </div>
      {active==="cuts" && <div className="panel review-toolbar">
        <details className="analysis-options" open={transcript.reviewedBy ? undefined : true}><summary>分析设置与重试</summary><div className="semantic-heading"><h3>语义审查</h3><span>{llm === "codex" ? "Codex" : llm?.model || "尚未配置模型"}</span></div>
        <details><summary>{policy.split("\n")[0].replace(/^# /,"")}</summary><div style={{whiteSpace:"pre-wrap",maxHeight:180,overflowY:"auto"}}>{policy.split("\n").slice(1).join("\n").trim().replace(/^## /gm,"")}</div></details>
        {asrBusy === "review" && progress && <p role="status">{progress.stage} · 已完成 {progress.done}/{progress.total} {progress.stage === "模型分析" ? "批" : "处"} · 本步已用 {Math.max(0,Math.floor((now-progress.since)/1000))} 秒</p>}
        <button className={transcript.reviewedBy ? "btn small rerun-review" : "btn primary wide"} disabled={locked||!!asrBusy || !segments.length || !transcript.proofread}
          onClick={() => llm ? run() : setSettingsOpen(true)}>
          {asrBusy === "review" ? "正在分析并复核切口…" : !llm ? "配置语义分析模型" : asrError ? "重试语义分析" : transcript.reviewedBy ? "重新分析" : "开始语义分析"}
        </button>
        </details>
        {transcript.reviewedBy && <>
          <header className="adoption-head"><div><strong>审查结果</strong><small>{candidates.length} 处候选 · 已采纳 {applied.length} 处</small></div>
            <button className="btn primary" disabled={!recommendedCuts.length||!!asrBusy} onClick={()=>useStore.getState().setCandidatesDropped(recommendedCuts.map(s=>s.id),true)}>{recommendedCuts.length?"采纳剪辑建议（"+recommendedCuts.length+"）":"无可批量采纳项"}</button></header>
          <button className="btn small inspect-toggle" aria-expanded={inspect} onClick={()=>setInspect(v=>!v)}>{inspect?"收起候选":"逐条查看"}（{candidates.length}）</button>
          {candidates.length>eligible.length && <small className="param-note">{candidates.length-eligible.length} 处需单独核对切点</small>}
        </>}
      </div>}
      {active==="transcript" && <div className="review-meta-row">Whisper · 已转录 {segments.length} 段</div>}
      <div className={"candidate-layout"+(wide && active==="cuts" && inspect?" wide":"")} hidden={active==="proof" || active==="cuts" && (!transcript.reviewedBy || !inspect)}>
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
                  <p className="seg-reason">{seg.dropped ? "已采用 · 取消勾选可恢复" : seg.verdict === "drop" ? "已核验 · 可采用" : seg.verdict === "review" ? "待试听 · 默认保留" : "保留"}</p>
                  {(seg.verdict === "drop" || seg.verdict === "review") && <p className="seg-reason">
                    前文：{segments[segments.indexOf(seg)-1]?.text || "片头"}<br/>
                    后文：{segments[segments.indexOf(seg)+1]?.text || "片尾"}
                  </p>}
                  {seg.alignment && <p className="seg-reason">{seg.alignment}{seg.paraStart != null && seg.paraEnd != null && ` · Paraformer ${fmtClock(seg.paraStart)}–${fmtClock(seg.paraEnd)}`}</p>}
                  {!seg.timingUnavailable && <button className="btn small" onClick={() => playSegment(seg.id, true)}>试听删后接缝</button>}
                  {seg.dropped && <button className="btn small" onClick={() => playSegment(seg.id)}>对照原音</button>}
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
              title={expanded ? undefined : "点击试听并展开"}
              onClick={() => { if (!window.getSelection()?.toString()) playSegment(seg.id, seg.dropped); }}
            >
              {active==="cuts"&&filter==="candidates"&&<button className="candidate-thumb" aria-label="预览候选" disabled={seg.timingUnavailable} onClick={e=>{e.stopPropagation();playSegment(seg.id,seg.dropped);}}><CandidateImage time={plan?.confirmedStage?sourceTime(plan.confirmedStage.sourceKeep,seg.start):seg.start}/></button>}
              <div className="seg-line">
                <input
                  type="checkbox"
                  disabled={!!asrBusy || seg.timingUnavailable || (!!seg.alignment && !seg.dropped && selectedSegmentId !== seg.id)}
                  checked={seg.dropped}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSegmentDropped(seg.id)}
                  title={seg.dropped ? "恢复此段" : "删除此段"}
                />
                <span className="seg-idx mono">{seg.id}</span>
                <span tabIndex={0} data-exact={seg.timingUnavailable ? "时间不可用" : fmtClock(seg.start) + " – " + fmtClock(seg.end)} className="seg-time mono" title={fmtClock(seg.start) + "–" + fmtClock(seg.end)}>{seg.timingUnavailable ? "时间不可用" : fmtTime(seg.start) + " – " + fmtTime(seg.end)}</span>
                <span className="seg-text">{captionText(seg) || "无文本"}</span>
                <button
                  className="seg-play"
                  disabled={seg.timingUnavailable}
                  title={seg.dropped ? "试听剪后接缝" : "试听原音"}
                  onClick={(e) => {
                    e.stopPropagation();
                    playSegment(seg.id, seg.dropped);
                  }}
                >
                  ▶
                </button>
              </div>
              {active==="cuts" && (seg.verdict==="review"||seg.verdict==="drop"||seg.dropped) && <div className="decision-row"><span>{seg.reason||"待试听"} · {(seg.end-seg.start).toFixed(2)} 秒</span><button className="btn small" disabled={!!asrBusy||seg.timingUnavailable||!!seg.alignment&&!seg.dropped&&!expanded} onClick={e=>{e.stopPropagation();toggleSegmentDropped(seg.id);}}>{seg.dropped?"恢复":"采纳"}</button></div>}
              {expanded && (wide && active==="cuts" && detailHost ? createPortal(detail,detailHost) : detail)}
            </div>
          );
        })}
        {visible.length === 0 && <p className="seg-empty-hint">当前筛选下没有段落</p>}
      </div>


      <aside className="candidate-detail" ref={setDetailHost}>{wide && active==="cuts" && !visible.some(s=>s.id===selectedSegmentId) && "选择一处候选查看原话与理由"}</aside></div>
      {!llm && (
        <button className="btn small settings-link" onClick={() => setSettingsOpen(true)}>
          语义模型设置…
        </button>
      )}
    </div>
  );
}
