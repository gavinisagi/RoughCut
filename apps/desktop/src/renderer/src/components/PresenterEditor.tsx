import {statusText,t} from "../interface-language";
import { sourceTime } from "../stage-time";
import { PresenterCanvas } from "./PresenterCanvas";
import { useStore } from "../store";
import { useEffect, useRef, useState } from "react";
import { clipEnd, validateLayout, type CutPlan, type VisualClip } from "@roughcut/core/pure";
import { loadLayout, saveLayout } from "../presenter-storage";
import { basename } from "../util";

function Seconds({ label, value, change }: {label: string; value: number; change: (v: number) => void}) {
  return <label>{label} <input type="number" step="any" min="0" value={Number.isFinite(value) ? value : ""}
    onChange={e => change(e.target.valueAsNumber)} /></label>;
}

function FramePicker({ clip, update }: { clip: VisualClip; update: (c: VisualClip) => void }) {
  const [frames, setFrames] = useState<number[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let active = true;
    window.roughcut.layoutFrames(clip.path).then(times => { if (active) setFrames(times); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [clip.path]);
  const seek = () => {
    if (ref.current && frames.length) ref.current.currentTime = frames[index] + .000001;
  };
  useEffect(seek, [frames, index]);
  return <div>
    <video ref={ref} muted preload="auto" src={'rcmedia://media/' + encodeURIComponent(clip.path)}
      onLoadedData={seek} onError={() => setError(t("此视频无法在帧选择器中解码"))} />
    {error && <p role="alert">{error && statusText(error)}</p>}
    <label>{t("源帧 ")}{index+1} · {(frames[index] ?? 0).toFixed(3)}{t(" 秒 ")}<input type="range" min="0" max={Math.max(0,frames.length-1)} value={index} onChange={e => setIndex(+e.target.value)} />
    </label>
    <button disabled={!frames.length || !!error} onClick={() => update({...clip, holds: [...clip.holds,{at: frames[index], extra: 1}]})}>{t("在此帧定格")}</button>
    {clip.holds.map((h,i) => <div key={i}>
      <Seconds label={h.at.toFixed(3) + t(" 秒处延长（秒）")} value={h.extra}
        change={extra => update({...clip, holds: clip.holds.map((v,j) => i === j ? {...v, extra} : v)})}/>
      <button onClick={() => update({...clip, holds: clip.holds.filter((_,j) => j !== i)})}>{t("移除定格")}</button>
    </div>)}
  </div>;
}

type Range = {start:number;end:number};
export function PresenterEditor({plan,selection,source,close}: {plan: CutPlan; selection:Range|null; source:string; close:()=>void}) {
  const [layout,setLayout]=useState(()=>loadLayout(plan,true));
  const [error,setError]=useState("");
  const compact=(t:number)=>plan.keepSegments.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(t,b)-a),0);
  const [anchor]=useState(()=>useStore.getState().playhead);
  const start=compact(selection?.start??anchor);
  const length=selection ? compact(selection.end)-start : Math.max(0,Math.min(1,plan.stats.outputDuration-start));
  const [selected,setSelected]=useState(()=>selection ? layout.clips.findIndex(c=>
    Math.abs(c.start-start)<.002 && Math.abs(clipEnd(c)-start-length)<.002) : Math.max(0,layout.clips.findIndex(c=>start>=c.start&&start<clipEnd(c))));
  const [drawing,setDrawing]=useState(false);
  const [draft,setDraft]=useState({...layout.circle,cropSize:.4});
  const clip=layout.clips[selected];
  const circle=clip?.circle ?? (clip ? layout.circle : draft);
  const video=plan.input.video!;
  let time=0,rem=clip?.start ?? start;
  for(const [a,b] of plan.keepSegments) {
    if(rem < b-a-1e-8) {time=a+rem;break;}
    rem-=b-a;
  }
  let conflict="";
  try { if(layout.mode==="circle") validateLayout(layout,plan.stats.outputDuration); }
  catch(e) {conflict=(e as Error).message;}
  const update=(c:VisualClip)=>setLayout({...layout,clips:layout.clips.map((v,i)=>i===selected?c:v)});
  return <div className="modal-backdrop"><section className="modal presenter-editor" role="dialog" aria-label={t("画面编排")}>
    <header className="composition-title"><h3>{t("编排片段")}</h3><span>{(clip?.start??start).toFixed(2)} – {(clip?clipEnd(clip):start+length).toFixed(2)}{t(" 秒")}</span></header><fieldset>
      {clip || length>0 ? <>
        <div className="composition-body"><div className="composition-stage">
        <PresenterCanvas width={video.width} height={video.height} source={source} time={plan.confirmedStage ? sourceTime(plan.confirmedStage.sourceKeep,time) : time}
          background={drawing?undefined:clip} circle={circle} onChange={c=>clip?update({...clip,circle:c}):setDraft({...c,cropSize:c.cropSize??1})}/>
        </div><aside className="composition-tools"><h4>{drawing?t("圈选人像"):t("调整画面")}</h4>
        <p>{drawing?t("从脸部中心向外拖动，确定圆窗范围。"):t("拖动圆窗调整位置，拖动右下角手柄缩放。")}</p>
      {layout.clips.length>0 && <div className="placement-list">{layout.clips.map((c,i)=><button key={i} aria-pressed={selected===i}
        onClick={()=>{setSelected(i);setDrawing(false);}}>{c.start.toFixed(2)}–{clipEnd(c).toFixed(2)}{t(" 秒 · ")}{basename(c.path)}</button>)}
        <label><input type="checkbox" checked={layout.mode==="circle"} onChange={e=>setLayout({...layout,mode:e.target.checked?"circle":"full"})}/>{t("启用画面编排")}</label></div>}
        {clip && <button onClick={()=>setDrawing(!drawing)}>{drawing?t("返回背景画布"):t("重新圈选人像")}</button>}
        {clip?.kind==="video" && <details><summary>{t("背景视频与定格")}</summary>
          <Seconds label={t("素材入点")} value={clip.from} change={from=>update({...clip,from})}/>
          <Seconds label={t("素材出点")} value={clip.to} change={to=>update({...clip,to})}/>
          <FramePicker key={clip.path} clip={clip} update={update}/></details>}
        {clip && <button onClick={()=>{setLayout({...layout,clips:layout.clips.filter((_,i)=>i!==selected)});setSelected(-1);setDrawing(true);}}>{t("移除这段编排")}</button>}
        </aside></div>
      </> : <p>{selection?t("所选时段已全部剪掉，请重选。"):t("请将播放头移至片段结束之前。")}</p>}
      {(conflict||error) && <p role="alert">{conflict||error}</p>}
      <div className="modal-actions"><button onClick={close}>{t("取消")}</button>
        <button disabled={!!conflict} onClick={()=>{try{saveLayout(plan,layout);close();}catch(e){setError(String(e));}}}>{t("保存编排")}</button>
      </div>
    </fieldset></section></div>;
}
