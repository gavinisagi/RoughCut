import {selectedClips,statusText,t} from "../interface-language";
import {useEffect,useState} from "react";
import {ModelConnection,ModelConfigButton} from "./ModelConnection";
import {modelHealth} from "../model-health";
import {useStore} from "../store";

export type AiPhase="combine"|"organize"|"ready"|"preflight"|"transcribe"|"proofread"|"review"|"complete"|"failure";
export type Timing={total:number;stages:Record<string,number>};
const names={combine:"正在校对并审查",organize:"正在整理最终字幕",ready:"AI 剪辑",preflight:"模型预检",transcribe:"正在转录",proofread:"正在校对字幕",review:"正在审查口播内容",complete:"AI 剪辑完成",failure:"剪辑失败"};
const format=(ms:number)=>ms<1000?t("不到 1 秒"):Math.round(ms/1000)+t(" 秒");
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
  const title=phase==="failure"?t(failedStep??"剪辑")+" "+t("失败"):t(names[phase]);
  return <section className="ai-status pipeline-card" data-phase={phase}>
    <header><h3>{phase==="complete"&&<b>✓</b>}{phase==="failure"&&<b>!</b>}{title}</h3>
      <ModelConfigButton/></header><ModelConnection/>
    {phase==="ready"&&<><p>{selectedClips(count)}</p><small>{model?t("转录 → 字幕校对 → 语义审查"):t("未配置模型，本次仅转录")}</small></>}
    {phase==="preflight"&&<p>{preflight??t("正在测试模型连接…")}</p>}
    {active&&phase!=="preflight"&&<p>{phase==="review"&&review?t(review.stage)+" · "+review.done+" / "+review.total+t(" 批"):t("片段 ")+index+" / "+count}</p>}
    {active&&<><div className="ai-meter pipeline-meter" role="progressbar" aria-label={title+t("进度")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i className={percent===undefined?"sweeping":""} style={percent===undefined?undefined:{width:percent+"%"}}/>{percent!==undefined&&<span>{percent}%</span>}</div><small>{t("已用 ")}{seconds}{t(" 秒")}</small></>}
    {example&&active&&<div className="ai-context"><small>{phase==="proofread"?t("待校对原文"):t("审查文本")}</small><p>{example}</p></div>}
    {phase==="failure"&&<><p role="alert">{error && statusText(error)}</p>{retained&&<small>{retained}</small>}</>}
    {phase==="complete"&&timing&&<><p>{t("总用时 ")}{format(timing.total)}</p><small>{Object.entries(timing.stages).map(([k,v])=>t(k)+" "+format(v)).join("　·　")}</small></>}
    {phase!=="complete"&&<footer>{active?<button className="btn small" onClick={cancel}>{t("取消")}</button>:<>
      <button className="btn primary" disabled={disabled||detecting} onClick={start}>{phase==="failure"?t("重试")+(failedStep??t("剪辑")):stopped?t("继续 AI 剪辑"):t("开始 AI 剪辑")}</button>
      {phase==="failure"&&<button className="btn" onClick={settings}>{t("模型设置")}</button>}</>}</footer>}
  </section>;
}
