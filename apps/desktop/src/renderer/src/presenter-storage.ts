import {selectedClip,updateClip} from "./project";
import { mapStageRanges, defaultLayout, computeKeepSegments, retimeLayout, type CutPlan, type PresenterLayout } from "@roughcut/core/pure";

export function sourceKeeps(plan: CutPlan, keep = plan.keepSegments) {
  return plan.confirmedStage ? mapStageRanges(plan.confirmedStage.sourceKeep,keep) : keep;
}

export function clipLayout(saved: NonNullable<import("./project").Clip["layout"]>, plan: CutPlan) {
  return retimeLayout(saved.layout,saved.sourceCoordinates ? saved.keep : sourceKeeps(plan,saved.keep),sourceKeeps(plan));
}

export function loadLayout(plan: CutPlan): PresenterLayout {
  const clip=selectedClip();
  if(clip) return clip.layout ? clipLayout(clip.layout,plan) : defaultLayout();
  const saved = localStorage.getItem("presenter-layout:" + plan.input.path);
  if (!saved) return defaultLayout();
  const data = JSON.parse(saved);
  const original = data.keep ?? computeKeepSegments(plan.cuts.filter(c=>c.kind !== "manual"),plan.stats.originalDuration);
  return clipLayout({layout:data.layout ?? data,keep:original,sourceCoordinates:data.sourceCoordinates},plan);
}

export function saveLayout(plan: CutPlan, layout: PresenterLayout) {
  const clip=selectedClip();
  if(clip) {updateClip(clip.id,{layout:{layout,keep:sourceKeeps(plan),sourceCoordinates:true}});return;}
  localStorage.setItem("presenter-layout:" + plan.input.path, JSON.stringify({layout,keep:sourceKeeps(plan),sourceCoordinates:true}));
}
