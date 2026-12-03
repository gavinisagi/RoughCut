import { captionText } from "./caption-text.js";
import type { CutPlan } from "./types.js";

function stamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return new Date(ms).toISOString().slice(11,23).replace(".",",");
}

/** Subtitle cue boundaries follow the same kept source ranges as the audio. */
export function renderCaptionSrt(plan: CutPlan) {
  const cues: string[] = [];
  let output = 0;
  for (const [a,b] of plan.keepSegments) {
    for (const row of plan.transcript?.segments ?? []) {
      const start = Math.max(a,row.start), end = Math.min(b,row.end);
      if (row.timingUnavailable || row.dropped || start >= end) continue;
      const text = captionText(row,[start,end]);
      if (!text?.trim()) continue;
      cues.push(`${cues.length+1}\n${stamp(output+start-a)} --> ${stamp(output+end-a)}\n${text.trim().replace(/\s*\n\s*/g," ")}\n`);
    }
    output += b-a;
  }
  return cues.join("\n");
}
