import {selectedClip,updateClip} from "./project";
import { defaultLayout, computeKeepSegments, retimeLayout, type CutPlan, type PresenterLayout } from "@roughcut/core/pure";

export function loadLayout(plan: CutPlan): PresenterLayout {
  const clip=selectedClip();
  if(clip) return clip.layout ? retimeLayout(clip.layout.layout,clip.layout.keep,plan.keepSegments) : defaultLayout();
  const saved = localStorage.getItem("presenter-layout:" + plan.input.path);
  if (!saved) return defaultLayout();
  const data = JSON.parse(saved);
  const original = data.keep ?? computeKeepSegments(plan.cuts.filter(c=>c.kind !== "manual"),plan.stats.originalDuration);
  return retimeLayout(data.layout ?? data,original,plan.keepSegments);
}

export function saveLayout(plan: CutPlan, layout: PresenterLayout) {
  const clip=selectedClip();
  if(clip) {updateClip(clip.id,{layout:{layout,keep:plan.keepSegments}});return;}
  localStorage.setItem("presenter-layout:" + plan.input.path, JSON.stringify({layout,keep:plan.keepSegments}));
}
