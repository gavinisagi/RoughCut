import {timelineCues} from "./timeline-captions.js";
import type { CutPlan } from "./types.js";

function stamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms / 60_000) % 60;
  const wholeSeconds = Math.floor(ms / 1000) % 60;
  return [hours, minutes, wholeSeconds].map(n => String(n).padStart(2, "0")).join(":")
    + "," + String(ms % 1000).padStart(3, "0");
}

/** Keep cue numbering and output time continuous across clip instances. */
export function projectSubtitles(plans: readonly CutPlan[]) {
  const rows:{start:number;end:number;text:string}[]=[];
  let offset = 0;
  for (const plan of plans) {
    for (const cue of timelineCues(plan)) {
      const text = cue.text.trim().replace(/\s*\n\s*/g, " ");
      if (!text) continue;
      rows.push({start:offset+cue.outputStart,end:offset+cue.outputEnd,text});
    }
    offset += plan.stats.outputDuration;
  }
  return subtitleDocument(rows);
}
export function subtitleDocument(rows:readonly {start:number;end:number;text:string}[]){
  const visible=rows.filter(row=>row.text.trim()&&row.start>=0&&Number.isFinite(row.end)&&
    Math.round(row.end*1000)>Math.round(row.start*1000));
  const blocks=visible.map((row,i)=>`${i+1}\n${stamp(row.start)} --> ${stamp(row.end)}\n${row.text.trim()}\n`);
  return {count: blocks.length, text: blocks.join("\n")};
}

export function renderCaptionSrt(plan: CutPlan) {
  return projectSubtitles([plan]).text;
}
