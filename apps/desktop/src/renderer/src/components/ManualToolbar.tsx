import {t} from "../interface-language";
import {outputTime} from "../stage-time";
import {instanceSourceTime} from "@roughcut/core/pure";
import {selectedClip} from "../project";
import { useEffect } from "react";
import { manualCuts, selectionStats } from "@roughcut/core/pure";
import { useStore } from "../store";

export function ManualToolbar({projectStart=0}:{projectStart?:number}) {
  const {plan,selection,manualMode,commitSelection,auditionSelection,undoManual} =
    useStore();
  useEffect(() => {
    const clear = (e: KeyboardEvent) => {
      if (e.key === "Escape") useStore.setState({selection:null});
    };
    window.addEventListener("keydown",clear);
    return () => window.removeEventListener("keydown",clear);
  },[]);
  if (!plan) return null;
  const stats = selection && selectionStats(plan,selection.start,selection.end,!!selectedClip());
  return <div className="manual-toolbar">
    <button className={"btn small"+(selection?" range-mode-hidden":"")} aria-pressed={manualMode} onClick={()=>{
      if(manualMode){useStore.setState({manualMode:false,selection:null});return;}
      const t=outputTime(plan.keepSegments,useStore.getState().playhead);
      const start=Math.min(t,Math.max(0,plan.stats.outputDuration-1));
      useStore.setState({manualMode:true,selection:{start:instanceSourceTime(plan,start),end:instanceSourceTime(plan,start+1),confirm:false}});
    }}>{t("选择范围")}</button>
    {manualMode && <>{selection ? <><details className="range-times"><summary>{t("选区 ")}{(projectStart+outputTime(plan.keepSegments,selection.start)).toFixed(2)} – {(projectStart+outputTime(plan.keepSegments,selection.end)).toFixed(2)}{t(" 秒")}</summary><div>{(["start","end"] as const).map((edge,i)=><label key={edge}>{i?t("终点"):t("起点")} <input aria-label={i?t("选区终点"):t("选区起点")} type="number" step=".01"
      min={projectStart} max={projectStart+plan.stats.outputDuration}
      key={edge+selection[edge]} defaultValue={(projectStart+outputTime(plan.keepSegments,selection[edge])).toFixed(3)}
      onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}
      onBlur={e=>{const t=e.currentTarget.valueAsNumber;if(!Number.isFinite(t))return;
        const value=instanceSourceTime(plan,Math.max(0,t-projectStart));
        if(i?value>selection.start:value<selection.end)useStore.setState({selection:{...selection,[edge]:value,confirm:false}});
        else e.currentTarget.value=e.currentTarget.defaultValue;
      }}/></label>)}</div></details>{stats?.reason&&<span>{t(stats.reason)}</span>}</> : <span>{t("拖动主轨波形选择范围")}</span>}
      {selection?.confirm && <button className="btn small" onClick={() => useStore.setState({
        selection:{...selection,confirm:false}})}>{t("段级定位 · 确认边界")}</button>}
      <button className="btn small" disabled={!stats || !!stats.reason} onClick={auditionSelection}>{t("试听接点")}</button>
      <button className="btn small primary" disabled={!stats || !!stats.reason || selection?.confirm} onClick={commitSelection}>{t("剪掉选区")}</button></>}
    {manualMode && selection && stats?.seconds && plan.input.video ? <button className="btn small" onClick={()=>{useStore.getState().stopPlayback();useStore.setState({presenterOpen:true});}}>{t("编排选区画面")}</button> : null}
    <button className="btn small" disabled={!manualCuts(plan).some(c=>c.enabled)} onClick={undoManual}>{t("撤销手动剪辑")}</button>
  </div>;
}
