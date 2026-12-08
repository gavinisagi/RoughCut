import {useEffect,useState} from "react";
import {ModelConnection,ModelConfigButton} from "./ModelConnection";
import {modelHealth} from "../model-health";
import {useStore} from "../store";

export type AiPhase="ready"|"preflight"|"transcribe"|"proofread"|"review"|"complete"|"failure";
export type Timing={total:number;stages:Record<string,number>};
const names={ready:"AI 剪辑",preflight:"模型预检",transcribe:"正在转录",proofread:"正在校对字幕",review:"正在审查口播内容",complete:"AI 剪辑完成",failure:"剪辑失败"};
const format=(ms:number)=>ms<1000?"不到 1 秒":Math.round(ms/1000)+" 秒";
export function AiStatus({phase,count,index=1,error,failedStep,retained,preflight,example,timing,model,disabled,stopped,start,cancel}:{
  phase:AiPhase;count:number;index?:number;error?:string|null;failedStep?:string;retained?:string;preflight?:string;example?:string;
  timing?:Timing;model:boolean;disabled?:boolean;stopped?:boolean;start:()=>void;cancel:()=>void
}){
  const progress=useStore(s=>s.asrProgress),review=useStore(s=>s.reviewProgress);
  const health=modelHealth();
  const detecting=health.codex.status!=="ok"&&health.http.status!=="ok"&&(health.codex.status==="pending"||health.http.status==="pending");
  const settings=()=>useStore.getState().setSettingsOpen(true);
  const active=!["ready","complete","failure"].includes(phase);
  const [seconds,setSeconds]=useState(0);
  useEffect(()=>{
    setSeconds(0);if(!active)return;
    const since=performance.now(),timer=setInterval(()=>setSeconds(Math.floor((performance.now()-since)/1000)),500);
    return ()=>clearInterval(timer);
  },[phase,index,active]);
  const percent=phase==="transcribe"&&progress>0?Math.round(progress*100):
    phase==="review"&&review?.total?Math.round(review.done/review.total*100):undefined;
  const title=phase==="failure"?(failedStep??"剪辑")+"失败":names[phase];
  return <section className="ai-status pipeline-card" data-phase={phase}>
    <header><h3>{phase==="complete"&&<b>✓</b>}{phase==="failure"&&<b>!</b>}{title}</h3>
      <ModelConfigButton/></header><ModelConnection/>
    {phase==="ready"&&<><p>已选 {count} 个片段</p><small>{model?"转录 → 字幕校对 → 语义审查":"未配置模型，本次仅转录"}</small></>}
    {phase==="preflight"&&<p>{preflight??"正在测试模型连接…"}</p>}
    {active&&phase!=="preflight"&&<p>{phase==="review"&&review?review.stage+" · "+review.done+" / "+review.total+" 批":"片段 "+index+" / "+count}</p>}
    {active&&<><div className="ai-meter pipeline-meter" role="progressbar" aria-label={title+"进度"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i className={percent===undefined?"sweeping":""} style={percent===undefined?undefined:{width:percent+"%"}}/>{percent!==undefined&&<span>{percent}%</span>}</div><small>已用 {seconds} 秒</small></>}
    {example&&active&&<div className="ai-context"><small>{phase==="proofread"?"待校对原文":"审查文本"}</small><p>{example}</p></div>}
    {phase==="failure"&&<><p role="alert">{error}</p>{retained&&<small>{retained}</small>}</>}
    {phase==="complete"&&timing&&<><p>总用时 {format(timing.total)}</p><small>{Object.entries(timing.stages).map(([k,v])=>k+" "+format(v)).join("　·　")}</small></>}
    {phase!=="complete"&&<footer>{active?<button className="btn small" onClick={cancel}>取消</button>:<>
      <button className="btn primary" disabled={disabled||detecting} onClick={start}>{phase==="failure"?"重试"+(failedStep??"剪辑"):stopped?"继续 AI 剪辑":"开始 AI 剪辑"}</button>
      {phase==="failure"&&<button className="btn" onClick={settings}>模型设置</button>}</>}</footer>}
  </section>;
}
