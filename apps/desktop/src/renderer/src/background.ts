import {backgroundTail} from "./background-tail";
import {clipDuration,toSource,speedParts} from "@roughcut/core/pure";
import {create} from "zustand";
import {clipEnd,defaultLayout,type PresenterCircle,type MediaInfo} from "@roughcut/core/pure";
import {project,type Clip} from "./project";
import {clipLayout} from "./presenter-storage";
import {validateTrack,type Block} from "./background-track";
export type {Block} from "./background-track";
import {useStore} from "./store";
import {selectClip} from "./project-actions";
import {sourceTime} from "./stage-time";

import {linkRecording,type RecordingLink} from "./recording-links";
import {recordEdit} from "./timeline-history";
type Pending={original?:Block;block:Block;prior:string|null;priorBackground:string|null;owner:string|null;time:number};
export const bg=create<{group:string[];placing:boolean;layer:"circle"|"background";pending:Pending|null;selected:string|null;draft:Block|null}>(()=>({group:[],placing:false,layer:"circle",pending:null,selected:null,draft:null}));
bg.subscribe((next,prev)=>{
  if(next.selected!==prev.selected && next.group===prev.group && next.group.length)
    bg.setState({group:[],placing:false});
});
export function applyPresenterPlacement(ids:string[],placement:Pick<PresenterCircle,"size"> & Partial<Pick<PresenterCircle,"x"|"y">>){
  const before=project.getState().backgrounds;
  const after=before.map(b=>ids.includes(b.id)?{...b,circle:{...(b.circle??defaultLayout().circle),...placement}}:b);
  validateTrack(after);
  const selected=bg.getState().selected;
  applyBackgroundEdit(before,after,selected,selected);
}
export function migrateBackgrounds(clips:Clip[]){
  let base=0;const out:Block[]=[],seen=new Set<string>();
  for(const c of clips){
    if(c.plan&&c.layout){
      const layout=clipLayout(c.layout,c.plan);
      layout.clips.forEach((v,i)=>{
        const id=v.instanceId??c.id+"-"+i;
        const prev=out.at(-1),start=base+v.start;
        if(prev && !!prev.disabled===(layout.mode==="full") && (prev.instanceId??prev.id)===id && Math.abs(clipEnd(prev)-start)<.001 && Math.abs((prev.offset??0)+clipEnd(prev)-prev.start-(v.offset??0))<.001){
          prev.visibleDuration=clipEnd(prev)-prev.start+clipEnd(v)-v.start;
        }else {
          const key=seen.has(id)?id+"@"+c.id+":"+i:id;
          seen.add(id);out.push({...v,start,id:key,disabled:layout.mode==="full",circle:v.circle??layout.circle});
        }
      });
    }
    base+=clipDuration(c);
  }
  return out;
}
export function blocks(){return project.getState().backgrounds.filter(b=>!b.disabled);}
export function trackEnd(){return project.getState().clips.reduce((n,c)=>n+clipDuration(c),0);}
export async function locate(t:number){
  if(t>=trackEnd()&&t<Math.max(...blocks().map(clipEnd))){
    useStore.getState().stopPlayback();
    backgroundTail.setState({time:t,playing:false});return;
  }
  backgroundTail.setState({time:null,playing:false});
  for(const c of project.getState().clips){
    if(!c.plan)continue;
    if(t<clipDuration(c)){
      if(project.getState().selected!==c.id)await selectClip(c.id);
      useStore.getState().seek(toSource(speedParts(c.plan.keepSegments,c.speeds),t));return;
    }
    t-=clipDuration(c);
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
  const len=Math.min(image?3:media.durationSec,(items.find(b=>b.start>t)?.start??(image?trackEnd():Infinity))-t);
  if(len<=.001)throw Error("请将播放头移至成片结束之前");
  const prior=project.getState().selected,time=useStore.getState().playhead;
  useStore.getState().stopPlayback();
  if(t>=trackEnd()&&!image){
    commitBlock(null,{id:crypto.randomUUID(),path:media.path,kind:"video",start:t,from:0,to:media.durationSec,
      sourceDuration:media.durationSec,visibleDuration:len,holds:[]});
    await locate(t);
    return;
  }
  await locate(t);
  if(!useStore.getState().plan?.input.video)throw Error("此处主轨没有可圈选的人物画面");
  bg.setState({layer:"circle",selected:null,pending:{prior,time,priorBackground:bg.getState().selected,owner:project.getState().selected,block:{id:crypto.randomUUID(),path:media.path,kind:image?"image":"video",start:t,from:0,to:image?len:media.durationSec,sourceDuration:image?undefined:media.durationSec,visibleDuration:len,holds:[],circle:{...defaultLayout().circle,cropSize:.4}}}});
}
export async function editPresenter(block:Block,cursor:number){
  if(bg.getState().pending)return;
  const prior=project.getState().selected,time=useStore.getState().playhead;
  useStore.getState().stopPlayback();
  if(cursor<block.start||cursor>=clipEnd(block))await locate(block.start);
  if(!useStore.getState().plan?.input.video)throw Error("此处主轨没有可圈选的人物画面");
  bg.setState({layer:"circle",draft:null,selected:null,pending:{original:block,block,prior,time,
    owner:project.getState().selected,priorBackground:block.id}});
}
export async function cancelBackground(){
  const p=bg.getState().pending;if(!p)return;
  bg.setState({pending:null,selected:p.priorBackground});
  if(p.prior&&project.getState().selected!==p.prior)await selectClip(p.prior);
  useStore.getState().seek(p.time);
}
export function commitBlock(old:Block|null,next:Block|null){
  const before=project.getState().backgrounds;
  const after=before.filter(b=>b.id!==old?.id);
  if(next)after.push(next);
  after.sort((a,b)=>a.start-b.start);
  validateTrack(after);
  applyBackgroundEdit(before,after,old?.id??null,next?.id??null);
}
export function deleteBackground(id:string,shiftLeft:boolean){
  const before=project.getState().backgrounds;
  const removed=before.find(block=>block.id===id);
  if(!removed)return;
  const duration=clipEnd(removed)-removed.start;
  const after=before.filter(block=>block.id!==id).map(block=>
    shiftLeft && block.start>removed.start ? {...block,start:Math.max(0,block.start-duration)} : block);
  validateTrack(after);
  applyBackgroundEdit(before,after,id,null);
}
export function toggleRecordingLinks(ids:string[]){
  const p=project.getState(),targets=p.backgrounds.filter(b=>ids.includes(b.id)&&b.kind==="video");
  if(!targets.length)return;
  const enable=targets.some(b=>!b.recordingId);
  const after=p.backgrounds.map(b=>targets.includes(b)&&enable!==!!b.recordingId?{...b,recordingId:enable?b.id:undefined}:b);
  // Rebuild only the affected link families, so unlinking one piece leaves its siblings linked.
  applyBackgroundEdit(p.backgrounds,after,bg.getState().selected,bg.getState().selected);
}
export function applyBackgroundEdit(before:Block[],after:Block[],prior:string|null,selected:string|null){
  const p=project.getState(),oldLinks=p.recordingLinks;
  const changed=new Set([...before.filter(b=>!after.includes(b)),...after.filter(b=>!before.includes(b))].map(b=>b.recordingId).filter(Boolean));
  let links:RecordingLink[]|undefined=oldLinks;
  if(changed.size){
    links=(oldLinks??[]).filter(l=>!changed.has(l.block.id));
    after=after.map(b=>{
      if(!b.recordingId||!changed.has(b.recordingId))return b;
      const linked={...b,recordingId:b.id};
      links!.push(linkRecording(linked,p.clips));return linked;
    });
  }
  project.setState({backgrounds:after,recordingLinks:links});
  bg.setState({pending:null,draft:null,selected});
  recordEdit({
    valid:redo=>JSON.stringify(project.getState().backgrounds)===JSON.stringify(redo?before:after),
    apply:redo=>{
      project.setState({backgrounds:redo?after:before,recordingLinks:redo?links:oldLinks});
      bg.setState({draft:null,selected:redo?selected:prior});
    }
  });
}
export function splitBackgroundBlocks(before:Block[],block:Block,time:number){
  if(!before.includes(block)||time<=block.start+.001||time>=clipEnd(block)-.001)return;
  const left={...block,visibleDuration:time-block.start};
  const right={...block,id:crypto.randomUUID(),start:time,offset:(block.offset??0)+time-block.start,visibleDuration:clipEnd(block)-time};
  const after=before.flatMap(b=>b===block?[left,right]:[b]);
  validateTrack(after);
  return {after,right};
}
export function splitBackground(block:Block,time:number){
  const before=project.getState().backgrounds;
  const edit=splitBackgroundBlocks(before,block,time);
  if(!edit)return;
  const {after,right}=edit;
  applyBackgroundEdit(before,after,block.id,right.id);
}

project.subscribe((next,prev)=>{
  const pending=bg.getState().pending;
  if(pending&&next.selected!==pending.owner)bg.setState({pending:null,draft:null});
  if(prev.backgrounds!==next.backgrounds && prev.clips!==next.clips)
    bg.setState({pending:null,draft:null,selected:null});
});
