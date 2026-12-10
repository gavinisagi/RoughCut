import {applyBackgroundEdit,bg} from "./background";
import {clipDuration} from "@roughcut/core/pure";
import {editWindow,windowLayout,validateTrack} from "./background-track";
import {selectedClip,project,type Clip} from "./project";
import { mapStageRanges, defaultLayout, computeKeepSegments, retimeLayout, type CutPlan, type PresenterLayout } from "@roughcut/core/pure";

export function sourceKeeps(plan: CutPlan, keep = plan.keepSegments) {
  return plan.confirmedStage ? mapStageRanges(plan.confirmedStage.sourceKeep,keep) : keep;
}

export function clipLayout(saved: NonNullable<import("./project").Clip["layout"]>, plan: CutPlan) {
  return retimeLayout(saved.layout,saved.sourceCoordinates ? saved.keep : sourceKeeps(plan,saved.keep),sourceKeeps(plan));
}

export function clipStart(clips:Clip[],id:string) {
  let start=0;
  for(const clip of clips){if(clip.id===id)break; start+=clipDuration(clip);}
  return start;
}
export function loadLayout(plan: CutPlan, includeDisabled=false): PresenterLayout {
  const clip=selectedClip();
  if(clip) {const p=project.getState();return windowLayout(p.backgrounds,clipStart(p.clips,clip.id),clipDuration(clip),includeDisabled);}
  const saved = localStorage.getItem("presenter-layout:" + plan.input.path);
  if (!saved) return defaultLayout();
  const data = JSON.parse(saved);
  const original = data.keep ?? computeKeepSegments(plan.cuts.filter(c=>c.kind !== "manual"),plan.stats.originalDuration);
  return clipLayout({layout:data.layout ?? data,keep:original,sourceCoordinates:data.sourceCoordinates},plan);
}

export function saveLayout(plan: CutPlan, layout: PresenterLayout) {
  const clip=selectedClip();
  if(clip) {
    const p=project.getState();
    const backgrounds=editWindow(p.backgrounds,clipStart(p.clips,clip.id),clipDuration(clip),layout);
    validateTrack(backgrounds);
    const selected=bg.getState().selected;
    applyBackgroundEdit(p.backgrounds,backgrounds,selected,selected);
    return;
  }
  localStorage.setItem("presenter-layout:" + plan.input.path, JSON.stringify({layout,keep:sourceKeeps(plan),sourceCoordinates:true}));
}
