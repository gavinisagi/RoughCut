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

export function PresenterEditor({plan, start, close}: {plan: CutPlan; start: number; close: () => void}) {
  const [layout, setLayout] = useState(() => loadLayout(plan));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [selected, setSelected] = useState(-1);
  const clip = layout.clips[selected];
  const duration = plan.stats.outputDuration;
  let conflict = "";
  try { if (layout.mode === "circle") validateLayout(layout, duration); }
  catch (e) { conflict = (e as Error).message; }
  const update = (c: VisualClip) => setLayout({...layout, clips: layout.clips.map((v,i) => i === selected ? c : v)});
  useEffect(() => { setPreview(""); }, [layout,plan]);
  async function add() {
    try {
      const media = await window.roughcut.layoutAsset();
      if (!media) return;
      const image = /\.(png|jpe?g|webp)$/i.test(media.path);
      const at = start;
      const c: VisualClip = {path: media.path, kind: image ? "image" : "video", start: at, from: 0,
        sourceDuration: image ? undefined : media.durationSec,
        to: Math.min(Math.max(0,duration-at), image ? 3 : media.durationSec), holds: []};
      setSelected(layout.clips.length);
      setLayout({...layout, clips: [...layout.clips,c]});
    } catch (e) { setError(String(e)); }
  }
  async function render() {
    setBusy(true); setError("");
    try { setPreview(await window.roughcut.layoutPreview(plan,layout)); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><section className="modal presenter-editor" role="dialog" aria-label="画面编排">
    <h3>画面编排</h3>
    <fieldset disabled={busy}>
      <label>构图 <select value={layout.mode} onChange={e => setLayout({...layout, mode: e.target.value as typeof layout.mode})}>
        <option value="full">全屏口播</option><option value="circle">素材主画面＋圆窗口播</option>
      </select></label>
      {layout.mode === "circle" && <>
        <div className="presenter-sliders">{([["x","水平位置"],["y","垂直位置"],["size","圆窗大小"],["focusX","水平取景"],["focusY","垂直取景"]] as const).map(([k,label]) =>
          <label key={k}>{label}<input type="range" min={k === "size" ? .1 : 0} max="1" step=".01" value={layout.circle[k]}
            onChange={e => setLayout({...layout, circle: {...layout.circle,[k]: +e.target.value}})}/></label>)}</div>
        <button onClick={() => void add()}>添加图片或视频</button>
        <ul>{layout.clips.map((c,i) => <li key={i}><button aria-pressed={selected === i} onClick={() => setSelected(i)}>
          {basename(c.path)} · {c.start.toFixed(2)}–{clipEnd(c).toFixed(2)} 秒</button></li>)}</ul>
        {clip && <div>
          <Seconds label="成片起点（秒）" value={clip.start} change={start => update({...clip,start})}/>
          {clip.kind === "video" && <Seconds label="素材入点" value={clip.from} change={from => update({...clip,from})}/>}
          <Seconds label={clip.kind === "image" ? "展示时长" : "素材出点"} value={clip.to} change={to => update({...clip,to})}/>
          {clip.kind === "video" && <FramePicker key={clip.path} clip={clip} update={update}/>}
          <button onClick={() => {setLayout({...layout,clips:layout.clips.filter((_,i) => i !== selected)}); setSelected(-1);}}>移除素材</button>
        </div>}
      </>}
      {(conflict || error) && <p role="alert">{conflict || error}</p>}
      {preview && <video src={preview} controls />}
      <div className="modal-actions"><button onClick={close}>取消</button>
        <button disabled={!!conflict} onClick={() => void render()}>{busy ? "正在生成预览…" : "预览成片"}</button>
        <button disabled={!!conflict} onClick={() => {try { saveLayout(plan,layout); close(); } catch(e) {setError(String(e));}}}>保存编排</button>
      </div>
    </fieldset>
  </section></div>;
}
