import {clipEnd,defaultLayout,validateLayout,type PresenterLayout,type VisualClip} from "@roughcut/core/pure";

export type Block = VisualClip & {id:string; recordingId?:string; disabled?:boolean};

/** Intersect a project-time block with a window; offsets are elapsed background time, including holds. */
function slice(block:Block, start:number, end:number):Block {
  return {...block,start,offset:(block.offset??0)+start-block.start,visibleDuration:end-start};
}

export function windowLayout(track:Block[], start:number, duration:number, includeDisabled=false):PresenterLayout {
  const end=start+duration;
  let visible=track.filter(b=>b.start<end && clipEnd(b)>start);
  const enabled=visible.filter(b=>!b.disabled);
  if(enabled.length || !includeDisabled) visible=enabled;
  const clips=visible.map(b=>{
    const a=Math.max(start,b.start),z=Math.min(end,clipEnd(b));
    const {id,disabled,recordingId,...part}=slice(b,a,z);
    return {...part,instanceId:id,start:a-start};
  });
  return {mode:enabled.length?"circle":"full",circle:clips[0]?.circle??defaultLayout().circle,clips};
}

/** Commit edits from the clip-local advanced editor while retaining the rest of the track. */
export function editWindow(track:Block[], start:number, duration:number, layout:PresenterLayout):Block[] {
  const end=start+duration;
  const original=windowLayout(track,start,duration,true);
  const changed=track.flatMap(b=>{
    const prior=original.clips.find(v=>v.instanceId===b.id);
    if(!prior)return [b];
    const next=layout.clips.find(v=>v.instanceId===b.id);
    if(layout.mode===original.mode && next && JSON.stringify(next)===JSON.stringify(prior))return [b];
    const parts:Block[]=[];
    if(b.start<start)parts.push({...slice(b,b.start,start),id:crypto.randomUUID()});
    if(next)parts.push({...next,recordingId:b.recordingId,id:b.id,start:start+next.start,disabled:layout.mode==="full",circle:next.circle??layout.circle});
    if(clipEnd(b)>end)parts.push({...slice(b,end,clipEnd(b)),id:crypto.randomUUID()});
    return parts;
  });
  for(const v of layout.clips)if(!original.clips.some(p=>p.instanceId===v.instanceId)){
    changed.push({...v,id:crypto.randomUUID(),start:start+v.start,circle:v.circle??layout.circle,disabled:layout.mode==="full"});
  }
  return changed.sort((a,b)=>a.start-b.start);
}

export function validateTrack(track:Block[]) {
  if(!Array.isArray(track) || track.some(b=>!b || typeof b.id!=="string" || !b.id ||
    !Number.isFinite(clipEnd(b)) || clipEnd(b)<=b.start || !Number.isFinite(b.offset??0) || (b.offset??0)<0) ||
    new Set(track.map(b=>b.id)).size!==track.length) throw Error("背景轨数据无效");
  validateLayout({...defaultLayout(),clips:track.filter(b=>!b.disabled)},Infinity);
}
