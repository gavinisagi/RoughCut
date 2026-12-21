import {restoreEdit,timelineHistory} from "../timeline-history";
import {ChapterPanel} from "./ChapterPanel";
import {chapterJob} from "../chapter-job";
import {JointReview} from "./JointReview";
import {result} from "../unified-review";
import {useInterfaceLanguage,selectedClips,statusText,t} from "../interface-language";
import {AiStatus,type AiPhase} from "./AiStatus";
import {ModelConnection,ModelConfigButton} from "./ModelConnection";
import {modelHealth} from "../model-health";
import {llmConfigOf} from "../store";
import {selectClip} from "../project-actions";
import {BatchPanel} from "./BatchPanel";
import {batch,runBatch} from "../batch-edit";
import {runSpoken,spoken} from "../spoken-edit";
import {createPortal} from "react-dom";
import {createContext,useContext,type ReactNode} from "react";
import {bg,commitBlock} from "../background";
import {basename} from "../util";
import {project} from "../project";
import {useEffect,useState} from "react";
import {adviceFor,pinned,setAdvice,useDraftRevision,useRoughDraft,togglePause} from "../rough-draft";
import { roughStagePreview } from "@roughcut/core/pure";
import { CaptionEditor } from "./CaptionEditor";
import { suggestRough,useStore } from "../store";
import { fmtTime } from "../util";
import { ReviewPanel } from "./ReviewPanel";

const FooterHost=createContext<HTMLElement|null>(null);
export function RoughFooter({dock,children}:{dock:boolean;children:ReactNode}){
  const host=useContext(FooterHost),footer=<footer className="rough-footer">{children}</footer>;
  return dock&&host?createPortal(footer,host):footer;
}
export function ParamsPanel() {
  const {selected,draft,layer,group}=bg();
  const track=project(p=>p.backgrounds);
  const original=selected?track.find(b=>b.id===selected):undefined;
  if(group.length>1)return <aside className="params-pane bg-inspector"><strong>{t("已选背景片段")} ({group.length})</strong><p>{t("使用背景轨上的批量编排按钮调整主轨画面")}</p></aside>;
  if(original){
    const block=draft??original,f=block.framing??{x:.5,y:.5,scale:1};
    const finish=()=>{const v=bg.getState().draft;if(v)commitBlock(original,v);};
    return <aside className="params-pane bg-inspector"><header><strong>{basename(block.path)}</strong><button className="btn small" onClick={()=>bg.setState({selected:null,draft:null})}>{t("完成")}</button></header>
      <div className="side-tabs">{(["circle","background"] as const).map(target=><button key={target} className={"side-tab "+(target===layer?"active":"")} onClick={()=>bg.setState({layer:target})}>{target==="circle"?t("人物圆窗"):t("背景")}</button>)}</div>
      {layer==="circle"?<p>{t("拖动监视器中的人物圆窗调整位置，拖动右下角手柄调整大小。")}</p>:
        (["x","y","scale"] as const).map((key,i)=><label key={key}>{[t("水平位置"),t("垂直位置"),t("大小")][i]} <output>{Math.round(f[key]*100)}%</output><input type="range" min={key==="scale"?.2:0} max={1} step=".01" value={f[key]}
          onChange={e=>bg.setState({draft:{...block,framing:{...f,[key]:+e.target.value}}})} onBlur={finish} onKeyUp={finish} onPointerUp={finish}/></label>)}
    </aside>;
  }
  return <SpokenCard/>;
}

export function SpokenCard(){
  const multi=batch(s=>s.selection),single=project(p=>p.selected);
  const batchBusy=batch(s=>s.running),loading=useStore(s=>s.loading),asr=useStore(s=>s.asrBusy);
  const plan=useStore(s=>s.plan),job=spoken(),clips=project(p=>p.clips);
  const english=useInterfaceLanguage(s=>s.language==="en");
  const health=modelHealth();
  const detecting=health.codex.status!=="ok"&&health.http.status!=="ok"&&(health.codex.status==="pending"||health.http.status==="pending");
  const configured=!!llmConfigOf(useStore(s=>s.settings));
  const ids=multi??(single?[single]:[]);
  const jobIds=multi??clips.map(c=>c.id);
  const report=result(s=>s.report);
  const captionOwner=project(p=>p.captionChanges);
  const lastEdit=timelineHistory(h=>h.undo.at(-1));
  const joint=report&&!job.busy&&job.applied!==undefined&&job.label.startsWith("已完成")&&
    (multi?job.scope===JSON.stringify([...multi].sort()):report.ids.includes(single??""));
  const jointReview=joint?<JointReview ids={report.ids}/>:undefined;
  const showResult=[ids,jobIds].some(scope=>job.scope===JSON.stringify([...scope].sort()));
  const [advanced,setAdvanced]=useState(false);
  const [section,setSection]=useState<"rough"|"ai"|null>(null);
  const [tabs,setTabs]=useState(false);
  const [visitedAI,setVisitedAI]=useState(false);
  const [captions,setCaptions]=useState(false);
  const [chapters,setChapters]=useState(false);
  const chapterBusy=chapterJob(s=>s.phase==="running");
  const subtitlesReady=!!single && !multi && !asr && !loading && !job.busy && !batchBusy && !!plan;
  const showCaptions=subtitlesReady && section==="ai" && captions;
  useEffect(()=>useStore.subscribe((s,prev)=>{
    if(s.tabRequest===prev.tabRequest)return;
    setChapters(false);setTabs(true);if(s.activeTab!=="params")setVisitedAI(true);setSection(s.activeTab==="params"?"rough":"ai");setCaptions(s.activeTab==="captions");
  }),[]);
  const disabled=job.busy||!!loading||!!asr||batchBusy;
  function show(next:"rough"|"ai"|null){setTabs(true);setSection(next);if(next==="ai")setVisitedAI(true);setCaptions(false);setChapters(false);setAdvanced(false);}
  const [host,setHost]=useState<HTMLDivElement|null>(null);
  return <FooterHost.Provider value={host}>{(tabs||subtitlesReady||clips.length>0)&&<nav className="spoken-tabs" aria-label={t("口播剪辑工具")}>
    {([[null,t("快捷")],["rough",t("粗剪")],["ai",t("AI 剪辑")]] as const).map(([key,label])=><button key={key??"quick"} aria-pressed={!chapters&&!showCaptions&&section===key} onClick={()=>show(key)}>{label}</button>)}
    {subtitlesReady&&<button aria-pressed={!chapters&&showCaptions} onClick={()=>{show("ai");setCaptions(true);}}>{english ? "Subtitles" : "字幕"}</button>}
    {clips.length>0&&<button aria-pressed={chapters} onClick={()=>setChapters(true)}>{t("章节")}</button>}
  </nav>}
  <aside className="params-pane spoken-card" data-open={chapters?"chapters":section??(advanced?"advanced":"closed")}>
    {chapters&&clips.length>0&&<ChapterPanel disabled={disabled}/>}
    {!chapters&&section===null&&<><header><div className="model-heading"><h3>{t("口播剪辑")}</h3><ModelConfigButton/></div><ModelConnection/><span>{selectedClips(job.busy?job.count:jobIds.length)}</span></header>
    <button className="btn primary spoken-start" disabled={detecting||disabled||chapterBusy||!ids.length} onClick={()=>{setSection(null);setCaptions(false);void runSpoken(jobIds);}}>{job.busy?statusText(job.label):t("一键口播剪辑")}</button>
    <small className="spoken-flow">{t("粗剪 → 转录校对 → 语义剪辑 → 字幕重组 → 章节分析")}</small>
    {job.busy?<button className="btn small" onClick={()=>job.controller?.abort()}>{t("取消")}</button>:
      showResult&&job.error?<p role="alert">{statusText(job.error)}</p>:showResult&&job.label&&<small role="status">{statusText(job.label)}<span className="spoken-timing">{Object.entries(job.times).map(([name,ms])=>t(name)+" "+(ms/1000).toFixed(1)+t(" 秒")).join(" · ")}</span> {job.applied!==undefined&&<span>{english?` · Automatically cut ${job.applied}`:` · 已自动剪除 ${job.applied} 处`}</span>} {(joint||plan?.transcript&&!multi)&&<button className="btn small" onClick={()=>{show("ai");}}>{t("查看结果")}</button>}</small>}
    {!job.busy&&showResult&&job.label.startsWith("已完成")&&job.captions&&job.captions.owner===captionOwner&&
      <small className="caption-result">{t(job.captions.message)} · {job.captions.before} → {job.captions.after}{t(" 条字幕")}</small>}
    {!job.busy&&showResult&&job.roughNotes.length>0&&<small className="rough-note">{[...new Set(job.roughNotes)].map(t).join(" · ")} · {t("可在粗剪中手动调整")}</small>}
    {!tabs&&!subtitlesReady&&<><button className="spoken-disclosure" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>{t("高级设置")}</button>
    <div hidden={!advanced} className="spoken-options">
      <button className="spoken-disclosure" disabled={disabled} onClick={()=>show("rough")}>{t("粗剪")}<small>{t("按波形收紧停顿")}</small></button>
      <button className="spoken-disclosure" disabled={disabled} onClick={()=>show("ai")}>{t("AI 剪辑")}<small>{t("转录、校对与语义审查")}</small></button>
    </div></>}</>}
    {!chapters&&section==="rough"&&<div className="spoken-options spoken-tool">{multi?<BatchPanel ids={multi}/>:<ParamsTab/>}</div>}
    <div className="spoken-options spoken-tool" hidden={chapters||section!=="ai"}>
      {visitedAI&&(multi?<><AiStatus phase={showResult?(job.busy?({预检:"preflight",转录:"transcribe",字幕校对:"proofread",语义审查:"review",字幕重组:"organize"}[job.phase] as AiPhase??"preflight"):job.error?"failure":job.label.startsWith("已完成")?"complete":"ready"):"ready"}
        index={job.index} count={ids.length} model={configured} error={statusText(job.error)} failedStep={job.phase} timing={{total:job.total,stages:job.times}}
        stopped={showResult&&job.label==="已取消"} disabled={disabled} start={()=>void runSpoken(ids,false)} cancel={()=>job.controller?.abort()}/>
        {!job.busy&&configured&&!jointReview&&<section className="accept-ai">
          <button className="btn" disabled={disabled||detecting} onClick={()=>void runSpoken(ids,false,true)}>{t("一键采纳并整理")}</button>
          <small>{t("采纳校对和剪切，含待试听建议，可撤销")}</small>
        </section>}
        {jointReview}
        {!job.busy&&showResult&&job.label.startsWith("已完成")&&clips.filter(c=>ids.includes(c.id)).map(c=><button className="btn small" key={c.id} onClick={()=>void selectClip(c.id).then(()=>useStore.getState().setActiveTab("review"))}>{t("查看结果 · ")}{basename(c.plan?.input.path??"")}</button>)}
        {clips.some(c=>ids.includes(c.id)&&c.plan?.transcript?.proofread)&&!job.busy&&<button className="btn small" disabled={disabled} onClick={()=>void runBatch(ids,"精剪",useStore.getState().params)}>{t("重新审查")}</button>}</>:
        (showCaptions?<CaptionEditor/>:<ReviewPanel jointReview={jointReview}/>))}
      {!multi&&!showCaptions&&job.busy&&<section className="accept-ai">
        <small role="status">{statusText(job.label)}</small>
        <button className="btn small" onClick={()=>job.controller?.abort()}>{t("取消")}</button>
      </section>}
      {!showCaptions&&joint&&<section className="accept-ai">
        {job.captions&&job.captions.owner===captionOwner&&<small>{t(job.captions.message)} · {job.captions.before} → {job.captions.after}{t(" 条字幕")}</small>}
        {job.adoption&&lastEdit===job.adoption?<button className="btn small" onClick={()=>void restoreEdit(false)}>{t("撤销本次采纳")}</button>:
          <><button className="btn" disabled={disabled||!configured} onClick={()=>void runSpoken(report.ids,false,true)}>{t("一键采纳并整理")}</button>
          <small>{selectedClips(report.ids.length)} · {t("采纳校对和剪切，含待试听建议，可撤销")}</small></>}
      </section>}
    </div>
  </aside><div className="spoken-footer-dock" hidden={chapters||section!=="rough"} ref={setHost}/></FooterHost.Provider>;
}

function ParamsTab() {
  const params = useStore((s) => s.params);
  const setParam = useStore((s) => s.setParam);
  const recompute = useStore((s) => s.recompute);
  const base=useStore(s=>s.plan);
  const draft=useRoughDraft(base);
  const plan=draft??base;
  const [confirm,setConfirm]=useState(false);
  useEffect(()=>{setConfirm(false);},[base,draft,recompute,params]);
  const history=useStore(s=>s.history);
  const [request,setRequest]=useState<AbortController|null>(null);
  const [failure,setFailure]=useState("");
  useEffect(()=>{
    setFailure("");setRequest(null);
  },[base]);
  useEffect(()=>()=>request?.abort(),[request]);
  const loading=useStore(s=>!!(s.loading||s.asrBusy));
  const working=spoken(s=>s.busy);
  const busy=loading||working||!!request;
  useDraftRevision();
  const advice=adviceFor(base);
  const ready=advice?.reason==="ready";
  const conflict=ready&&(params.padAfter+params.padBefore>params.targetGap+1e-8||params.targetGap>params.minSilence);
  async function recommend(reset=false){
    const controller=new AbortController();
    setRequest(controller);setFailure("");
    try{await suggestRough(controller.signal,reset);}
    catch(e){if(!controller.signal.aborted)setFailure(statusText(e instanceof Error?e.message:String(e)));}
    finally{setRequest(active=>active===controller?null:active);}
  }
  const summary=plan && roughStagePreview(plan);
  const original=plan?.confirmedStage?.original??plan?.input.path;
  const range=plan?.sourceRange;
  const cuts=plan?.cuts.filter(c=>c.kind==="pause" && (!range||c.remove[1]>range[0]&&c.remove[0]<range[1]))??[];
  const sample=cuts.find(c=>c.enabled);
  const stale=JSON.stringify(params)!==JSON.stringify(plan?.params);
  return <section className="panel card rough-inspector">
    <div className="rough-scroll" title={original}>
    {base&&!base.transcript&&!base.confirmedStage&&<>
      <div className="rough-auto">
        {request?<><span role="status">{t("正在分析人声…")}</span>
          <button className="btn small" onClick={()=>{request.abort();setRequest(null);}}>{t("取消")}</button></>:
          <><button className="btn small" disabled={busy} onClick={()=>void recommend()}>{t("推荐参数")}</button>
          {ready&&<span>{t("底噪")} {advice.floor} dBFS</span>}
          {!!Object.keys(pinned(base)).length&&<button className="btn small" disabled={busy}
            onClick={()=>void recommend(true)}>{t("重置手调")}</button>}</>}
      </div>
      {(failure||advice||request)&&<div className="rough-note" role="status">{failure||(request?"":conflict?t("请确保两侧保留之和不超过目标，且目标不超过最短停顿"):
        ready?(advice.uncertain?t("已保留不确定的停顿"):t("建议已填入，可修改或试听")):
        (t(advice?.reason==="unavailable"?"语音检测不可用":"无法区分人声与底噪")+" · "+t("可在粗剪中手动调整")))}</div>}
    </>}
    <fieldset className="rough-fields" disabled={busy}><RoughFields params={params} setParam={setParam}/></fieldset>
    {ready&&draft&&!conflict&&!stale&&sample&&<div className="rough-auto">
      <button className="btn small" onClick={()=>useStore.getState().playCut(sample.id,draft)}>{t("试听切点")}</button>
      <span>{fmtTime(sample.remove[0])} – {fmtTime(sample.remove[1])}</span>
    </div>}

    {draft&&!stale&&<details className="rough-debug"><summary>{t("检测详情")}</summary><div className="rough-candidates">{cuts.map((c,index)=><div key={c.id}>
      <label><input type="checkbox" checked={c.enabled} onChange={()=>base&&plan&&togglePause(base,plan,c)}/><span><strong>{t("静音间隔 ")}{index+1}</strong><small>{fmtTime(c.remove[0])} – {fmtTime(c.remove[1])}</small></span></label><span>{c.removedDuration.toFixed(2)}{t(" 秒")}</span>
      <button className="btn small" onClick={()=>useStore.getState().playCut(c.id,plan??undefined)}>{t("试听")}</button>
    </div>)}</div></details>}
    </div><RoughFooter dock={!!draft}>
    {!confirm && <>
    {draft&&!stale&&<div className="rough-summary">{cuts.length ? (t("已选 ") + (summary?.count??0) + " / " + (cuts.length) + t(" 处 · 可缩短 ") + (summary?.removed.toFixed(2)) + t(" 秒")) : t("未发现可剪停顿，可调整检测参数")}</div>}
    <div className="batch-actions"><button className="btn" disabled={busy} onClick={()=>{if(base)setAdvice(base);recompute();}}>{t(ready?"手动分析":"分析停顿")}</button>
      {cuts.length>0 && <button className="btn primary" disabled={busy||conflict||stale||!history||!summary?.count||!summary.duration}
        onClick={()=>setConfirm(true)}>{t("确认粗剪")}</button>}</div></>}
    {confirm&&<div role="dialog" aria-label={t("确认应用粗剪")} className="rough-confirm"><strong>{t("从主轨移除 ")}{summary?.count}{t(" 处停顿？")}</strong><p>{t("成片将缩短 ")}{summary?.removed.toFixed(2)}{t(" 秒。")}</p><button className="btn" onClick={()=>setConfirm(false)}>{t("取消")}</button> <button className="btn primary" disabled={busy||conflict||stale} onClick={()=>{setConfirm(false);void useStore.getState().switchRoughStage();}}>{t("应用到主轨")}</button></div>}
    </RoughFooter>
  </section>;
}

function Slider(props: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="slider-field" title={props.hint}>
      <div className="slider-head">
        <span>{props.label}</span>
        <span className="mono slider-value">{props.fmt(props.value)}</span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function RoughFields({params,setParam}:{params:import("@roughcut/core/pure").AnalysisParams;setParam:(key:keyof import("@roughcut/core/pure").AnalysisParams,value:number)=>void}) {
  return <>
        <Slider
          label={t("目标停顿")}
          hint={t("剪完后每处停顿的时长")}
          value={params.targetGap}
          min={0.1}
          max={1.0}
          step={0.05}
          fmt={(v) => ((v.toFixed(2)) + t(" 秒"))}
          onChange={(v) => setParam("targetGap", v)}
        />
        <Slider
          label={t("最短停顿")}
          hint={t("短于此的停顿不动（呼吸/字间隙）")}
          value={params.minSilence}
          min={0.2}
          max={2.0}
          step={0.05}
          fmt={(v) => ((v.toFixed(2)) + t(" 秒"))}
          onChange={(v) => setParam("minSilence", v)}
        />
        <Slider
          label={t("静音阈值")}
          hint={t("低于此音量视为静音")}
          value={params.thresholdDb}
          min={-60}
          max={-20}
          step={1}
          fmt={(v) => `${v.toFixed(0)} dB`}
          onChange={(v) => setParam("thresholdDb", v)}
        />
        <div className="pad-row">
          <label className="pad-field">
            <span>{t("段尾保留 (ms)")}</span>
            <input
              type="number"
              min={0}
              max={500}
              step={10}
              value={Math.round(params.padAfter * 1000)}
              onChange={(e) => setParam("padAfter", Number(e.target.value) / 1000)}
              title={t("间隔中贴住上一句尾巴的最少留量，防止切掉字尾")}
            />
          </label>
          <label className="pad-field">
            <span>{t("段首保留 (ms)")}</span>
            <input
              type="number"
              min={0}
              max={500}
              step={10}
              value={Math.round(params.padBefore * 1000)}
              onChange={(e) => setParam("padBefore", Number(e.target.value) / 1000)}
              title={t("间隔中贴住下一句开头的最少留量，防止切掉字头")}
            />
          </label>
        </div>
  </>;
}
