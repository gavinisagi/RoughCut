import {statusText,t} from "../interface-language";
import {clipEnvelopes} from "../seams";
import {project} from "../project";
import {engine} from "../audio/PreviewEngine";
import { useEffect, useRef, useState } from "react";
import type { CutPlan, PresenterLayout } from "@roughcut/core/pure";
import { useStore } from "../store";

import { sourceTime, outputTime } from "../stage-time";
let renderQueue = Promise.resolve();

type Props = {plan: CutPlan; layout: PresenterLayout; visible: boolean};
export function ComposedPlayer({plan,layout,visible}: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const request = useStore(s => s.compactRequest);
  const playing = useStore(s => s.playMode === "compact");
  const [url,setUrl] = useState("");
  const [ready,setReady] = useState(false);
  const [error,setError] = useState("");
  const [attempt,retry] = useState(0);
  // Parent keys this component by media, retained ranges and saved composition.
  const snapshot = useRef({plan,layout}).current;
  useEffect(() => {
    let current = true;
    let ownedUrl = "";
    const timer = setTimeout(() => {
      renderQueue = renderQueue.then(async () => {
        if (!current) return;
        try {
          const result = await window.roughcut.layoutPreview(snapshot.plan,snapshot.layout,await clipEnvelopes(project.getState().selected??undefined));
          if (!current) { await window.roughcut.releaseLayoutPreview(result); return; }
          ownedUrl = result;
          setUrl(result);
        } catch (e) { if (current) setError(String(e)); }
      });
    },150);
    return () => {
      current=false;
      clearTimeout(timer);
      if (ownedUrl) void window.roughcut.releaseLayoutPreview(ownedUrl);
    };
  },[snapshot,attempt]);

  useEffect(()=>{
    if(error && playing) useStore.getState().stopPlayback();
  },[error,playing]);
  useEffect(()=>{
    const v=ref.current;
    if(!v || !ready || !visible) return;
    const ranges=snapshot.plan.keepSegments;
    const align=()=>{const t=outputTime(ranges,useStore.getState().playhead);
      if(Math.abs(v.currentTime-t)>.001) v.currentTime=t;};
    align();
    if(!playing) {
      return useStore.subscribe((next,prev)=>{
        if(next.playMode==="idle" && next.playhead!==prev.playhead) align();
      });
    }
    let active=true,frame=0;
    const tick=()=>{
      if(!active)return;
      if(!v.seeking && !v.paused) useStore.setState({playhead:sourceTime(ranges,v.currentTime)});
      frame=requestAnimationFrame(tick);
    };
    void v.play().then(()=>{if(active) tick();}).catch(e=>{if(active)setError(String(e));});
    return ()=>{active=false;cancelAnimationFrame(frame);v.pause();};
  },[ready,url,visible,playing,request,snapshot]);
  return <>
    {url && <video ref={ref} src={url} data-composed-preview="" playsInline preload="auto"
      style={{visibility:visible && ready?"visible":"hidden"}}
      onLoadedMetadata={e=>{e.currentTarget.volume=engine.volume;for(const t of Array.from(e.currentTarget.textTracks))t.mode="disabled";}}
      onLoadedData={()=>setReady(true)} onError={()=>setError(t("无法解码编排预览"))}
      onEnded={()=>{if(visible && playing){useStore.setState({playhead:snapshot.plan.keepSegments.at(-1)?.[1] ?? 0});useStore.getState().finishCompact();}}}/>}
    {visible && (!ready || error) && <div className="video-placeholder" role="status">{error?
      <><p>{error && statusText(error)}</p><button className="btn" onClick={()=>{setError("");setReady(false);setUrl("");retry(n=>n+1);}}>{t("重新生成预览")}</button></>:
      playing?t("正在渲染画面编排，完成后播放…"):t("正在生成画面编排预览…")}</div>}
  </>;
}
