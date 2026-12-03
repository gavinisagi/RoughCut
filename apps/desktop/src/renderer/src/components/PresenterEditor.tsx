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
      onLoadedData={seek} onError={() => setError("此视频无法在帧选择器中解码")} />
    {error && <p role="alert">{error}</p>}
    <label>源帧 {index+1} · {(frames[index] ?? 0).toFixed(3)} 秒
      <input type="range" min="0" max={Math.max(0,frames.length-1)} value={index} onChange={e => setIndex(+e.target.value)} />
    </label>
    <button disabled={!frames.length || !!error} onClick={() => update({...clip, holds: [...clip.holds,{at: frames[index], extra: 1}]})}>在此帧定格</button>
    {clip.holds.map((h,i) => <div key={i}>
      <Seconds label={h.at.toFixed(3) + " 秒处延长（秒）"} value={h.extra}
        change={extra => update({...clip, holds: clip.holds.map((v,j) => i === j ? {...v, extra} : v)})}/>
      <button onClick={() => update({...clip, holds: clip.holds.filter((_,j) => j !== i)})}>移除定格</button>
    </div>)}
  </div>;
}

type Range = {start:number;end:number};
export function PresenterEditor({plan,selection,source,close}: {plan: CutPlan; selection:Range|null; source:string; close:()=>void}) {
  const [layout,setLayout]=useState(()=>loadLayout(plan));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [preview,setPreview]=useState("");
  const compact=(t:number)=>plan.keepSegments.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(t,b)-a),0);
  const [anchor]=useState(()=>useStore.getState().playhead);
  const start=compact(selection?.start??anchor);
  const length=selection ? compact(selection.end)-start : Math.max(0,Math.min(1,plan.stats.outputDuration-start));
  const [selected,setSelected]=useState(()=>selection ? layout.clips.findIndex(c=>
    Math.abs(c.start-start)<.002 && Math.abs(clipEnd(c)-start-length)<.002) : -1);
  const [drawing,setDrawing]=useState(selected<0);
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
  useEffect(()=>{setPreview("");},[layout,plan]);
  async function add() {
    try {
      const media=await window.roughcut.layoutAsset();
      if(!media)return;
      const image=/\.(png|jpe?g|webp)$/i.test(media.path);
      const span=clip?clipEnd(clip)-clip.start:length;
      const c:VisualClip={path:media.path,kind:image?"image":"video",start:clip?.start ?? start,from:0,
        to:image?span:Math.min(span,media.durationSec),visibleDuration:span,holds:[],
        sourceDuration:image?undefined:media.durationSec,circle:{...circle}};
      const clips=clip?layout.clips.map((v,i)=>i===selected?c:v):[...layout.clips,c];
      validateLayout({...layout,mode:"circle",clips},plan.stats.outputDuration);
      setLayout({...layout,mode:"circle",clips});setSelected(clip?selected:clips.length-1);
      setDrawing(false);setError("");
    } catch(e) {setError(String(e));}
  }
  async function render() {
    setBusy(true);setError("");
    try {setPreview(await window.roughcut.layoutPreview(plan,layout));}
    catch(e){setError(String(e));} finally {setBusy(false);}
  }
  return <div className="modal-backdrop"><section className="modal presenter-editor" role="dialog" aria-label="画面编排">
    <header className="composition-title"><h3>编排片段</h3><span>{(clip?.start??start).toFixed(2)} – {(clip?clipEnd(clip):start+length).toFixed(2)} 秒</span></header><fieldset disabled={busy}>
      {clip || length>0 ? <>
        <div className="composition-body"><div className="composition-stage">
        <PresenterCanvas width={video.width} height={video.height} source={source} time={plan.confirmedStage ? sourceTime(plan.confirmedStage.sourceKeep,time) : time}
          background={drawing?undefined:clip} circle={circle} onChange={c=>clip?update({...clip,circle:c}):setDraft({...c,cropSize:c.cropSize??1})}/>
        </div><aside className="composition-tools"><h4>{drawing?"圈选人像":"调整画面"}</h4>
        <p>{drawing?"从脸部中心向外拖动，确定圆窗范围。":"拖动圆窗调整位置，拖动右下角手柄缩放。"}</p>
      {layout.clips.length>0 && <div className="placement-list">{layout.clips.map((c,i)=><button key={i} aria-pressed={selected===i}
        onClick={()=>{setSelected(i);setDrawing(false);}}>{c.start.toFixed(2)}–{clipEnd(c).toFixed(2)} 秒 · {basename(c.path)}</button>)}
        <label><input type="checkbox" checked={layout.mode==="circle"} onChange={e=>setLayout({...layout,mode:e.target.checked?"circle":"full"})}/>启用画面编排</label></div>}
        {clip && <button onClick={()=>setDrawing(!drawing)}>{drawing?"返回背景画布":"重新圈选人像"}</button>}
        <button className="btn primary" onClick={()=>void add()}>{clip?"更换背景":"选择背景图片或视频"}</button>
        {clip?.kind==="video" && <details><summary>背景视频与定格</summary>
          <Seconds label="素材入点" value={clip.from} change={from=>update({...clip,from})}/>
          <Seconds label="素材出点" value={clip.to} change={to=>update({...clip,to})}/>
          <FramePicker key={clip.path} clip={clip} update={update}/></details>}
        {clip && <button onClick={()=>{setLayout({...layout,clips:layout.clips.filter((_,i)=>i!==selected)});setSelected(-1);setDrawing(true);}}>移除这段编排</button>}
        </aside></div>
      </> : <p>{selection?"所选时段已全部剪掉，请重选。":"请将播放头移至片段结束之前。"}</p>}
      {(conflict||error) && <p role="alert">{conflict||error}</p>}
      {preview && <video src={preview} controls/>}
      <div className="modal-actions"><button onClick={close}>取消</button>
        <button disabled={!!conflict} onClick={()=>void render()}>{busy?"正在生成预览…":"预览成片"}</button>
        <button disabled={!!conflict} onClick={()=>{try{saveLayout(plan,layout);close();}catch(e){setError(String(e));}}}>保存编排</button>
      </div>
    </fieldset></section></div>;
}
