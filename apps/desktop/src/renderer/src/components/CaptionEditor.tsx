import { useState } from "react";
import { captionText, editCaption, replaceCaption, type SpeechSegment, type Transcript } from "@roughcut/core/pure";
import { useStore } from "../store";
import { fmtTime } from "../util";

export function CaptionEditor() {
  const transcript = useStore(s => s.plan?.transcript);
  const busy = useStore(s => !!s.asrBusy);
  const [find,setFind] = useState("");
  const [replacement,setReplacement] = useState("");
  const [undo,setUndo] = useState<{before: Transcript; after: Transcript} | null>(null);
  if (!transcript?.segments.length) return <div className="panel card">
    <p>生成转写后即可编辑字幕。</p>
    <button className="btn" onClick={() => useStore.getState().setActiveTab("review")}>前往语义修剪</button>
  </div>;

  const rows = transcript.segments;
  const visible = find ? rows.filter(row => captionText(row).includes(find)) : rows;
  const matches = find ? rows.reduce((n,row) => n + captionText(row).split(find).length - 1,0) : 0;
  function change(transform: (row: SpeechSegment) => SpeechSegment, batch = false) {
    const {plan,asrBusy} = useStore.getState();
    if (!plan?.transcript || asrBusy) return;
    const before = plan.transcript;
    const after = {...before,segments:before.segments.map(transform)};
    useStore.setState({plan:{...plan,transcript:after}});
    setUndo(batch ? {before,after} : null);
  }
  function revert() {
    const {plan} = useStore.getState();
    if (undo && plan?.transcript === undo.after) useStore.setState({plan:{...plan,transcript:undo.before}});
    setUndo(null);
  }
  function locate(row: SpeechSegment) {
    const store = useStore.getState();
    store.stopPlayback();
    store.seek(row.start);
  }
  return <section className="panel card caption-editor" aria-label="字幕编辑">
    <div className="caption-search">
      <label>查找<input value={find} onChange={e => setFind(e.target.value)}/></label>
      <label>替换为<input value={replacement} onChange={e => setReplacement(e.target.value)}/></label>
      <button className="btn primary" disabled={busy || !matches || find === replacement}
        onClick={() => change(row => replaceCaption(row,find,replacement),true)}>全部替换</button>
    </div>
    <div className="caption-count" aria-live="polite">
      {find ? `${visible.length} 条字幕 · 匹配 ${matches} 处` : `共 ${rows.length} 条字幕`}
      {undo?.after === transcript && <button className="btn small" disabled={busy} onClick={revert}>撤销替换</button>}
    </div>
    {visible.map(row => <div key={row.id} className="caption-row">
      <button className="btn small mono" disabled={row.timingUnavailable} onClick={() => locate(row)}
        title="定位到字幕起点">{row.timingUnavailable ? "时间待定" : fmtTime(row.start)}</button>
      <input aria-label={`第 ${row.id} 条字幕`} value={captionText(row)} disabled={busy}
        onFocus={() => {
          const {playMode,playhead,seek} = useStore.getState();
          if (playMode === "idle" && !row.timingUnavailable && (playhead < row.start || playhead >= row.end)) seek(row.start);
        }}
        onChange={e => change(s => s.id === row.id ? editCaption(s,e.target.value) : s)}/>
    </div>)}
  </section>;
}
