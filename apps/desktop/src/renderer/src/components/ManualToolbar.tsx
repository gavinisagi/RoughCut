import {selectedClip} from "../project";
import { useEffect } from "react";
import { manualCuts, selectionStats } from "@roughcut/core/pure";
import { useStore } from "../store";

export function ManualToolbar() {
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
    <button className="btn small" aria-pressed={manualMode} onClick={() =>
      useStore.setState({manualMode:!manualMode,selection:null})}>波形选区</button>
    {manualMode && <>{selection ? <span>{selection.start.toFixed(3)} – {selection.end.toFixed(3)} 秒 ·
      {stats?.reason || " 可剪 " + stats?.seconds.toFixed(3) + " 秒"}</span> : <span>拖动波形选择片段</span>}
      {selection?.confirm && <button className="btn small" onClick={() => useStore.setState({
        selection:{...selection,confirm:false}})}>段级定位 · 确认边界</button>}
      <button className="btn small" disabled={!stats || !!stats.reason} onClick={auditionSelection}>试听接点</button>
      <button className="btn small primary" disabled={!stats || !!stats.reason || selection?.confirm} onClick={commitSelection}>剪掉选区</button></>}
    {manualMode && selection && stats?.seconds && plan.input.video ? <button className="btn small" onClick={()=>{useStore.getState().stopPlayback();useStore.setState({presenterOpen:true});}}>编排选区画面</button> : null}
    <button className="btn small" disabled={!manualCuts(plan).some(c=>c.enabled)} onClick={undoManual}>撤销手动剪辑</button>
  </div>;
}
