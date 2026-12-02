import type { CutPlan } from "@roughcut/core/pure";
type Ranges = CutPlan["keepSegments"];

export function outputTime(ranges: Ranges, source: number) {
  return ranges.reduce((sum,[a,b]) => sum + Math.max(0, Math.min(source,b)-a),0);
}

export function sourceTime(ranges: Ranges, output: number) {
  for (const [a,b] of ranges) {
    if (output < b-a-1e-8) return a+Math.max(0,output);
    output -= b-a;
  }
  return ranges.at(-1)?.[1] ?? 0;
}
