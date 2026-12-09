import {clipDuration,speedParts,toOutput} from "@roughcut/core/pure";
import {timelineCues,type CutPlan} from "@roughcut/core/pure";
import type {Clip} from "./project";

export interface Subtitle {key:string;start:number;end:number;text:string}
export interface CaptionChanges {
  notes:Subtitle[];
  removed:{clip:string;id:number;start:number;end:number}[];
}
export interface EditorCue extends Subtitle {
  source?:CaptionChanges["removed"][number];
}
export const emptyChanges:CaptionChanges={notes:[],removed:[]};
export function checkChanges(value:CaptionChanges){
  if(!value||!Array.isArray(value.notes)||!Array.isArray(value.removed)||
    value.notes.some(c=>!c||typeof c.key!=="string"||typeof c.text!=="string"||!validRange(c))||
    new Set(value.notes.map(c=>c.key)).size!==value.notes.length||
    value.removed.some(c=>!c||typeof c.clip!=="string"||!Number.isFinite(c.id)||!validRange(c)))throw Error("字幕数据无效");
}
function validRange(c:{start:number;end:number}){
  return Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start;
}
export function projectCues(clips:readonly Clip[],changes:CaptionChanges=emptyChanges):EditorCue[]{
  let offset=0;
  const rows:EditorCue[]=[];
  for(const clip of clips){
    if(!clip.plan)continue;
    const parts=speedParts(clip.plan.keepSegments,clip.speeds);
    const owner=clip.captionOrigin??clip.id;
    for(const cue of timelineCues(clip.plan)){
      if(changes.removed.some(r=>r.clip===owner&&r.id===cue.id&&r.start<cue.end&&r.end>cue.start))continue;
      rows.push({key:clip.id+":"+cue.key,text:cue.text,start:offset+toOutput(parts,cue.start),end:offset+toOutput(parts,cue.end),
        source:{clip:owner,id:cue.id,start:cue.start,end:cue.end}});
    }
    offset+=clipDuration(clip);
  }
  for(const note of changes.notes)if(note.start<offset)rows.push({...note,end:Math.min(note.end,offset)});
  return rows.sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function clipCues(rows:Subtitle[],start:number,duration:number){
  const end=start+duration;
  return rows.filter(r=>r.start<end&&r.end>start&&r.text.trim()).map(r=>({...r,start:Math.max(r.start,start)-start,end:Math.min(r.end,end)-start}));
}
// Form non-overlapping display intervals so simultaneous captions appear together.
export function displayCues(rows:Subtitle[]){
  const points=[...new Set(rows.flatMap(r=>[r.start,r.end]))].sort((a,b)=>a-b);
  return points.slice(1).flatMap((end,i)=>{
    const start=points[i],text=rows.filter(r=>r.start<=start&&r.end>start).map(r=>r.text).join("\n");
    return text?[{start,end,text}]:[];
  });
}
