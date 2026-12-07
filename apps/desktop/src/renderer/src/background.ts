import {create} from "zustand";
import {clipEnd,defaultLayout,validateLayout,type VisualClip,type MediaInfo} from "@roughcut/core/pure";
import {project,type Clip} from "./project";
import {clipLayout,sourceKeeps} from "./presenter-storage";
import {useStore} from "./store";
import {selectClip} from "./project-actions";
import {sourceTime} from "./stage-time";

export type Block=VisualClip & {id:string};
type Saved=Clip["layout"];
type Entry={id:string;before:Saved;after:Saved};
type Pending={block:Block;prior:string|null;priorBackground:string|null;owner:string|null;time:number};
export const bg=create<{layer:"circle"|"background";pending:Pending|null;selected:string|null;draft:Block|null;undo:Entry[][];redo:Entry[][]}>(()=>({layer:"circle",pending:null,selected:null,draft:null,undo:[],redo:[]}));
export function blocks(clips=project.getState().clips){
  let base=0;const out:Block[]=[],seen=new Set<string>();
  for(const c of clips){
    if(c.plan&&c.layout){
      const layout=clipLayout(c.layout,c.plan);
      if(layout.mode==="circle")layout.clips.forEach((v,i)=>{
        const id=v.instanceId??c.id+"-"+i;
        const prev=out.at(-1),start=base+v.start;
        if(prev && (prev.instanceId??prev.id)===id && Math.abs(clipEnd(prev)-start)<.001 && Math.abs((prev.offset??0)+clipEnd(prev)-prev.start-(v.offset??0))<.001){
          prev.visibleDuration=clipEnd(prev)-prev.start+clipEnd(v)-v.start;
        }else {
          const key=seen.has(id)?id+"@"+c.id+":"+i:id;
          seen.add(id);out.push({...v,start,id:key,circle:v.circle??layout.circle});
        }
      });
    }
    base+=c.plan?.stats.outputDuration??0;
  }
  return out;
}
export function trackEnd(){return project.getState().clips.reduce((n,c)=>n+(c.plan?.stats.outputDuration??0),0);}
export async function locate(t:number){
  for(const c of project.getState().clips){
    if(!c.plan)continue;
    if(t<c.plan.stats.outputDuration){
      if(project.getState().selected!==c.id)await selectClip(c.id);
      useStore.getState().seek(sourceTime(c.plan.keepSegments,t));return;
    }
    t-=c.plan.stats.outputDuration;
  }
}
export async function insertBackground(t:number,media?:MediaInfo){
  if(bg.getState().pending)return;
  media??=await window.roughcut.layoutAsset()??undefined;
  if(!media)return;
  const image=/\.(png|jpe?g|webp)$/i.test(media.path);
  if(!image&&!media.video)throw Error("请选择图片或视频");
  const items=blocks();
  if(items.some(b=>t>=b.start&&t<clipEnd(b)))throw Error("请将背景放在背景轨的空白处");
  const len=Math.min(image?3:media.durationSec,(items.find(b=>b.start>t)?.start??trackEnd())-t);
  if(len<=.001)throw Error("请将播放头移至成片结束之前");
  const prior=project.getState().selected,time=useStore.getState().playhead;
  useStore.getState().stopPlayback();await locate(t);
  if(!useStore.getState().plan?.input.video)throw Error("此处主轨没有可圈选的人物画面");
  bg.setState({layer:"circle",selected:null,pending:{prior,time,priorBackground:bg.getState().selected,owner:project.getState().selected,block:{id:crypto.randomUUID(),path:media.path,kind:image?"image":"video",start:t,from:0,to:image?len:media.durationSec,sourceDuration:image?undefined:media.durationSec,visibleDuration:len,holds:[],circle:{...defaultLayout().circle,cropSize:.4}}}});
}
export async function cancelBackground(){
  const p=bg.getState().pending;if(!p)return;
  bg.setState({pending:null,selected:p.priorBackground});
  if(p.prior&&project.getState().selected!==p.prior)await selectClip(p.prior);
  useStore.getState().seek(p.time);
}
export function commitBlock(old:Block|null,next:Block|null){
  let base=0;const entries:Entry[]=[];
  const clips=project.getState().clips.map(c=>{
    if(!c.plan)return c;
    const start=base; base+=c.plan.stats.outputDuration;
    const layout=c.layout?clipLayout(c.layout,c.plan):defaultLayout();
    const before=layout.clips;
    let list=before.filter((v,i)=>!old||((v.instanceId??c.id+"-"+i)!==(old.instanceId??old.id)||start+clipEnd(v)<=old.start+.000001||start+v.start>=clipEnd(old)-.000001));
    const a=next?Math.max(next.start,start):0,b=next?Math.min(clipEnd(next),base):0;
    if(next&&b>a+.000001){
      const {id,...v}=next;
      list=[...list,{...v,instanceId:id,start:a-start,offset:(v.offset??0)+a-v.start,visibleDuration:b-a}];
    }else if(list.length===before.length)return c;
    const updated={...layout,mode:"circle" as const,clips:list.sort((a,b)=>a.start-b.start)};
    validateLayout(updated,c.plan.stats.outputDuration);
    const after={layout:updated,sourceCoordinates:true,keep:sourceKeeps(c.plan)};
    entries.push({id:c.id,before:c.layout,after});return {...c,layout:after};
  });
  project.setState({clips});bg.setState(s=>({pending:null,draft:null,selected:next?.id??null,undo:[...s.undo,entries],redo:[]}));
}
export function history(reverse:boolean){
  const state=bg.getState(),from=reverse?state.redo:state.undo,entries=from.at(-1);
  if(!entries)return;
  const clips=project.getState().clips;
  if(entries.some(e=>clips.find(c=>c.id===e.id)?.layout!==(reverse?e.before:e.after)))return;
  project.setState({clips:clips.map(c=>{const e=entries.find(x=>x.id===c.id);return e?{...c,layout:reverse?e.after:e.before}:c;})});
  bg.setState(reverse?{redo:from.slice(0,-1),undo:[...state.undo,entries],selected:null}:{undo:from.slice(0,-1),redo:[...state.redo,entries],selected:null});
}

project.subscribe((next,prev)=>{
  const pending=bg.getState().pending;
  if(pending&&next.selected!==pending.owner)bg.setState({pending:null,draft:null});
  if(prev.clips.length&&!next.clips.some(c=>prev.clips.some(p=>p.id===c.id)))
    bg.setState({pending:null,draft:null,selected:null,undo:[],redo:[]});
});
