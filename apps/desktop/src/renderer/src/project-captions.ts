import {originalParts,clipDuration,speedParts,toOutput} from "@roughcut/core/pure";
import {timelineCues,type CutPlan} from "@roughcut/core/pure";
import type {Clip} from "./project";

export interface Subtitle {key:string;start:number;end:number;text:string}
export interface CaptionChanges {
  notes:(Subtitle & {anchors?:Anchor[]})[];
  removed:{clip:string;id:number;start:number;end:number}[];
}
export interface EditorCue extends Subtitle {
  needsReview?:boolean;
  noteKey?:string;
  source?:CaptionChanges["removed"][number];
}
export const emptyChanges:CaptionChanges={notes:[],removed:[]};
export function checkChanges(value:CaptionChanges){
  if(!value||!Array.isArray(value.notes)||!Array.isArray(value.removed)||
    value.notes.some(c=>!c||((c.anchors!==undefined)&&(!Array.isArray(c.anchors)||c.anchors.some(a=>!a||typeof a.owner!=="string"||!validRange(a))))||typeof c.key!=="string"||typeof c.text!=="string"||!validRange(c))||
    new Set(value.notes.map(c=>c.key)).size!==value.notes.length||
    value.removed.some(c=>!c||typeof c.clip!=="string"||!Number.isFinite(c.id)||!validRange(c)))throw Error("字幕数据无效");
}
function validRange(c:{start:number;end:number}){
  return Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start;
}
interface Anchor {owner:string;start:number;end:number}
function captionSpans(clips:readonly Clip[]){
  let output=0;
  return clips.flatMap(clip=>clip.plan?originalParts(clip.plan,clip.plan.keepSegments,clip.speeds).map(part=>{
    const start=output;
    output+=(part.end-part.start)/part.rate;
    return {...part,owner:clip.captionOrigin??clip.id,outputStart:start,outputEnd:output};
  }):[]);
}
export function anchorNotes(clips:readonly Clip[],notes:CaptionChanges["notes"]){
  const spans=captionSpans(clips);
  return notes.map(note=>note.anchors?note:{...note,anchors:spans.flatMap(span=>{
    const a=Math.max(note.start,span.outputStart),b=Math.min(note.end,span.outputEnd);
    return b>a?[{owner:span.owner,start:span.start+(a-span.outputStart)*span.rate,end:span.start+(b-span.outputStart)*span.rate}]:[];
  })});
}
export function projectCues(clips:readonly Clip[],changes:CaptionChanges=emptyChanges):EditorCue[]{
  let offset=0;
  const rows:EditorCue[]=[];
  const splitTimes:number[]=[];
  let previousOwner:string|undefined;
  for(const clip of clips){
    if(!clip.plan)continue;
    const parts=speedParts(clip.plan.keepSegments,clip.speeds);
    const owner=clip.captionOrigin??clip.id;
    if(previousOwner===owner)splitTimes.push(offset);
    previousOwner=owner;
    const previous=rows.at(-1);
    const range=clip.plan.sourceRange;
    for(const cue of timelineCues(clip.plan)){
      if(changes.removed.some(r=>r.clip===owner&&r.id===cue.id&&r.start<cue.end&&r.end>cue.start))continue;
      const start=offset+toOutput(parts,cue.start),end=offset+toOutput(parts,cue.end);
      const segment=clip.plan.transcript?.segments.find(s=>s.id===cue.id);
      const needsReview=!!(range && segment && (segment.start<range[0] && cue.start===range[0] || segment.end>range[1] && cue.end===range[1]));
      if(needsReview && previous?.source?.clip===owner && previous.source.id===cue.id &&
        Math.abs(previous.end-start)<1e-6 && previous===rows.at(-1)){
        previous.end=end;
        previous.source.end=cue.end;
        if(previous.text!==cue.text)previous.text+=cue.text;
        previous.needsReview=true;
        continue;
      }
      rows.push({needsReview,key:clip.id+":"+cue.key,text:cue.text,start:offset+toOutput(parts,cue.start),end:offset+toOutput(parts,cue.end),
        source:{clip:owner,id:cue.id,start:cue.start,end:cue.end}});
    }
    offset+=clipDuration(clip);
  }
  const spans=captionSpans(clips);
  for(const note of changes.notes){
    if(!note.anchors){
      if(note.start<offset)rows.push({...note,end:Math.min(note.end,offset)});
      continue;
    }
    const intervals:{start:number;end:number}[]=[];
    for(const span of spans)for(const anchor of note.anchors){
      if(anchor.owner!==span.owner)continue;
      const a=Math.max(anchor.start,span.start),b=Math.min(anchor.end,span.end);
      if(b-a<1e-8)continue;
      const start=span.outputStart+(a-span.start)/span.rate,end=span.outputStart+(b-span.start)/span.rate;
      const last=intervals.at(-1);
      if(last&&Math.abs(last.end-start)<1e-7)last.end=end;
      else intervals.push({start,end});
    }
    intervals.forEach((range,index)=>rows.push({...range,needsReview:splitTimes.some(time=>time>range.start && time<range.end),key:index?note.key+"#"+index:note.key,noteKey:note.key,text:note.text}));
  }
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
