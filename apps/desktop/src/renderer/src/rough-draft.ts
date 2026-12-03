import {create} from "zustand";
import type {CutPlan} from "@roughcut/core/pure";

// Object identity invalidates a preview when its underlying edit changes.
const drafts=new WeakMap<CutPlan,CutPlan>();
const changes=create(()=>0);
export function roughDraft(base?:CutPlan|null){return base&&drafts.get(base);}
export function useRoughDraft(base?:CutPlan|null){return changes(()=>roughDraft(base));}
export function previewRough(base:CutPlan,draft:CutPlan){drafts.set(base,draft);changes.setState(n=>n+1,true);}
export function useDraftRevision(){return changes();}
