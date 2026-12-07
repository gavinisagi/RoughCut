import {timelineCues} from "./timeline-captions.js";
import type { CutPlan } from "./types.js";

function stamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return new Date(ms).toISOString().slice(11,23).replace(".",",");
}

/** Subtitle cue boundaries follow the same kept source ranges as the audio. */
export function renderCaptionSrt(plan: CutPlan) {
  return timelineCues(plan).filter(c=>c.text.trim()).map((c,i)=>
    `${i+1}\n${stamp(c.outputStart)} --> ${stamp(c.outputEnd)}\n${c.text.trim().replace(/\s*\n\s*/g," ")}\n`
  ).join("\n");
}
