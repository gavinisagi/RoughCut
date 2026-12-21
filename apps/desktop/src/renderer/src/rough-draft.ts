import {create} from "zustand";
import {normalizePlan,withCutEnabled,type CutPlan,type Cut} from "@roughcut/core/pure";

// Object identity invalidates a preview when its underlying edit changes.
const drafts=new WeakMap<CutPlan,CutPlan>();
const changes=create(()=>0);
export function roughDraft(base?:CutPlan|null){return base&&drafts.get(base);}
export function useRoughDraft(base?:CutPlan|null){return changes(()=>roughDraft(base));}
// Remember vetoes even if a temporary slider setting hides the whole pause.
const vetoes=new WeakMap<CutPlan,Cut[]>();
function overlaps(a:Cut,b:Cut){return a.pause[0]<b.pause[1]&&b.pause[0]<a.pause[1];}
export function togglePause(base:CutPlan,draft:CutPlan,cut:Cut){
  const keep=(vetoes.get(base)??[]).filter(v=>!overlaps(v,cut));
  if(cut.enabled)keep.push(cut);
  vetoes.set(base,keep);
  drafts.set(base,withCutEnabled(draft,cut.id,!cut.enabled));
  changes.setState(n=>n+1,true);
}
export function previewRough(base:CutPlan,draft:CutPlan){
  const keep=vetoes.get(base);
  if(keep?.length){
    const cuts=draft.cuts.map(c=>c.kind==="pause"&&keep.some(v=>overlaps(c,v))?{...c,enabled:false}:c);
    draft=normalizePlan({...draft,cuts});
  }
  drafts.set(base,draft);
  changes.setState(n=>n+1,true);
}
export function useDraftRevision(){return changes();}

// Overrides belong to the uncommitted clip instance, never to the next selection.
type Params=import("@roughcut/core/pure").AnalysisParams;
type Advice=import("@roughcut/core/pure").PauseAdvice;
const overrides=new WeakMap<CutPlan,Partial<Params>>();
const advice=new WeakMap<CutPlan,Advice>();
export function pinParam(base:CutPlan,key:keyof Params,value:number){
  overrides.set(base,{...overrides.get(base),[key]:value});
}
export function pinned(base:CutPlan){return overrides.get(base)??{};}
export function adviceFor(base?:CutPlan|null){return base?advice.get(base):undefined;}
export function setAdvice(base:CutPlan,result?:Advice){
  if(result)advice.set(base,result);
  else advice.delete(base);
  changes.setState(n=>n+1,true);
}
export function clearPins(base:CutPlan){
  overrides.delete(base);
}
