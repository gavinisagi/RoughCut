import type { SpeechSegment } from "@roughcut/core/pure";
import { useStore } from "../store";

function boundary(node: Node, offset: number, rows: SpeechSegment[], end: boolean) {
  const text = node.parentElement?.closest(".seg-text");
  const row = rows.find(r => r.id === Number(text?.closest("[data-seg]")?.getAttribute("data-seg")));
  if (!text || !row || row.timingUnavailable) return null;
  const prefix = document.createRange();
  prefix.selectNodeContents(text);
  prefix.setEnd(node,offset);
  const pos = prefix.toString().length - Number(end);
  const words = row.words ?? [];
  const joined = words.map(w=>w.text).join("");
  let cursor = -(joined.length - joined.trimStart().length);
  if (joined.trim() === row.text) {
    for (const word of words) {
      cursor += word.text.length;
      if (pos < cursor) return {time:end ? word.end : word.start, exact:true};
    }
  }
  return {time:end ? row.end : row.start, exact:false};
}

export function selectTranscriptRange(rows: SpeechSegment[]) {
  const selected = window.getSelection();
  if (!selected?.rangeCount || selected.isCollapsed) return;
  const range = selected.getRangeAt(0);
  const first = boundary(range.startContainer,range.startOffset,rows,false);
  const last = boundary(range.endContainer,range.endOffset,rows,true);
  if (!first || !last || first.time >= last.time) return;
  const bounds=useStore.getState().plan?.sourceRange;
  const start=Math.max(bounds?.[0]??0,first.time),end=Math.min(bounds?.[1]??Infinity,last.time);
  if(start>=end)return;
  useStore.getState().stopPlayback();
  useStore.setState({manualMode:true,playhead:start,
    selection:{start,end,confirm:start!==first.time || end!==last.time || !first.exact || !last.exact}});
}
