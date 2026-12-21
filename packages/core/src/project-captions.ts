import {originalParts,clipDuration,speedParts,toOutput,type SpeedRange} from "./speed.js";
import {applyLayout,planLayout,type CaptionLayout,type Fragment} from "./caption-layout.js";
import {timelineCues} from "./timeline-captions.js";
import {captionText} from "./caption-text.js";
import type {CutPlan,SpeechSegment} from "./types.js";
import {applyModelLayout,validModelLayout,type ModelLayout} from "./caption-model.js";

interface Clip {id:string;asset:string;plan?:CutPlan;speeds?:SpeedRange[];captionOrigin?:string}

export interface Subtitle {key:string;start:number;end:number;text:string}
export interface CaptionChanges {
  modelLayout?:ModelLayout;
  layout?:CaptionLayout;
  notes:(Subtitle & {anchors?:Anchor[]})[];
  removed:{clip:string;id:number;start:number;end:number}[];
}
export interface EditorCue extends Subtitle {
  clipId?:string;
  needsReview?:boolean;
  overBudget?:boolean;
  locked?:boolean;
  whisper?:boolean;
  fragments?:Fragment[];
  sources?:CaptionChanges["removed"];
  groupKey?:string;
  noteKey?:string;
  source?:CaptionChanges["removed"][number];
}
export const emptyChanges:CaptionChanges={notes:[],removed:[]};
export function checkChanges(value:CaptionChanges){
  if(!value||(value.modelLayout!==undefined&&!validModelLayout(value.modelLayout))||!Array.isArray(value.notes)||!Array.isArray(value.removed)||
    (value.layout!==undefined&&(!Array.isArray(value.layout)||value.layout.some(g=>
      !Array.isArray(g)||!g.length||g.some(k=>typeof k!=="string"))))||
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
// Only use a real word boundary with matching corrected text. No interpolation.
function phrases(segment:SpeechSegment,cue:Subtitle,projectTime:(t:number)=>number){
  const words=segment.words;
  if(!words?.length||words.map(w=>w.text).join("").trim()!==segment.text?.trim()||
    words.some((w,i)=>!(w.start>=segment.start&&w.end<=segment.end&&w.end>w.start)||
      (i>0&&w.start<words[i-1].end)))return;
  const texts=words.map(w=>captionText(segment,[w.start,w.end]));
  if(texts.join("")!==cue.text||texts.some(t=>!t.trim()))return;
  const parts:Fragment[]=[];
  let text="",start=cue.start;
  for(let i=0;i<words.length;i++){
    text+=texts[i];
    const next=words[i+1];
    if(!next)break;
    // ASR subword tokens inside an English word are never phrase breaks.
    if(/[\p{Script=Latin}\d]$/u.test(text)&&/^[\p{Script=Latin}\d]/u.test(texts[i+1]))continue;
    const gap=projectTime(next.start)-projectTime(words[i].end);
    if(gap<.12&&!/[，。！？；、,:;!?]$/.test(text.trimEnd())&&
       !/^(?:然后|但是|所以|接下来|因为|以及|另外|我们|可以)/.test(texts[i+1])&&
       !/\s$/.test(text)&&!/^\s/.test(texts[i+1]))continue;
    parts.push({text,start,end:projectTime(words[i].end)});
    start=projectTime(next.start);text="";
  }
  if(parts.length)return [...parts,{text,start,end:cue.end}];
}

export function projectCues(clips:readonly Clip[],changes:CaptionChanges=emptyChanges){
  const rows=sourceCues(clips,changes,!!(changes.layout||changes.modelLayout));
  const grouped=changes.modelLayout?applyModelLayout(rows,changes.modelLayout):rows;
  return changes.layout?applyLayout(grouped,changes.layout):grouped;
}
export function organizeCaptions(clips:readonly Clip[],changes:CaptionChanges=emptyChanges){
  return {...changes,modelLayout:undefined,layout:planLayout(sourceCues(clips,changes,true))};
}

export function sourceCues(clips:readonly Clip[],changes:CaptionChanges=emptyChanges,withWords=false):EditorCue[]{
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

    const range=clip.plan.sourceRange;
    const segments=new Map(clip.plan.transcript?.segments.map(segment=>[segment.id,segment]));
    for(const cue of timelineCues(clip.plan)){
      if(changes.removed.some(r=>r.clip===owner&&r.id===cue.id&&r.start<cue.end&&r.end>cue.start))continue;
      const start=offset+toOutput(parts,cue.start),end=offset+toOutput(parts,cue.end);
      const segment=segments.get(cue.id);
      const previous=rows.at(-1);
      const needsReview=!!(range && segment && (segment.start<range[0] && cue.start===range[0] || segment.end>range[1] && cue.end===range[1]));
      if((needsReview||cue.partial||previous?.needsReview) && previous?.source?.clip===owner && previous.source.id===cue.id &&
        Math.abs(previous.end-start)<1e-6 && previous.source.end<=cue.start+1e-7){
        previous.end=end;
        previous.source.end=cue.end;
        // Identical aligned words at different positions are real repetitions.
        const timed=segment?.words?.length&&segment.words.map(w=>w.text).join("").trim()===segment.text?.trim();
        if(timed||previous.text!==cue.text)previous.text+=cue.text;
        previous.fragments=undefined;
        previous.whisper=!!segment&&previous.source.start===segment.start&&cue.end===segment.end&&
          clip.plan.transcript?.timingSource==="whisper";
        previous.needsReview=!!segment&&(previous.source.start>segment.start||cue.end<segment.end||
          previous.text!==captionText(segment));
        continue;
      }
      const locked=clip.plan.transcript?.cueEdits?.[cue.key]!==undefined||
        clip.plan.transcript?.boundaries?.some(b=>b.accepted&&(b.previous===cue.id||b.next===cue.id));
      const row={clipId:clip.id,key:clip.id+":"+cue.key,text:cue.text,start,end};
      const fragments=withWords&&!locked&&segment&&segment.start===cue.start&&segment.end===cue.end
        ?phrases(segment,row,t=>offset+toOutput(parts,t)):undefined;
      rows.push({...row,whisper:clip.plan.transcript?.timingSource==="whisper"&&segment?.start===cue.start&&segment.end===cue.end,needsReview:needsReview||cue.partial,locked,fragments,
        source:{clip:owner,id:cue.id,start:cue.start,end:cue.end}});
    }
    offset+=clipDuration(clip);
  }
  const spans=captionSpans(clips);
  for(const note of changes.notes){
    if(!note.anchors){
      if(note.start<offset)rows.push({...note,noteKey:note.key,end:Math.min(note.end,offset)});
      continue;
    }
    const intervals:{start:number;end:number}[]=[];
    let retained=0;
    for(const span of spans)for(const anchor of note.anchors){
      if(anchor.owner!==span.owner)continue;
      const a=Math.max(anchor.start,span.start),b=Math.min(anchor.end,span.end);
      if(b-a<1e-8)continue;
      retained+=b-a;
      const start=span.outputStart+(a-span.start)/span.rate,end=span.outputStart+(b-span.start)/span.rate;
      const last=intervals.at(-1);
      if(last&&Math.abs(last.end-start)<1e-7)last.end=end;
      else intervals.push({start,end});
    }
    const partial=retained+1e-7<note.anchors.reduce((n,a)=>n+a.end-a.start,0);
    intervals.forEach((range,index)=>rows.push({...range,needsReview:partial||splitTimes.some(time=>time>range.start && time<range.end),key:index?note.key+"#"+index:note.key,noteKey:note.key,text:note.text}));
  }
  return rows.sort((a,b)=>a.start-b.start||a.end-b.end);
}
// Form non-overlapping display intervals so simultaneous captions appear together.
export function displayCues(rows:Subtitle[]){
  const visible=rows.filter(row=>row.text.trim()&&row.start>=0&&row.end>row.start);
  const points=[...new Set(visible.flatMap(r=>[r.start,r.end]))].sort((a,b)=>a-b);
  return points.slice(1).flatMap((end,i)=>{
    const start=points[i],text=visible.filter(r=>r.start<=start&&r.end>start).map(r=>r.text).join("\n");
    return text?[{start,end,text}]:[];
  });
}

export function editCaptions(clips:readonly Clip[],base:CaptionChanges,rows:EditorCue[],
    changes:{prior?:EditorCue;next?:Subtitle}[]):CaptionChanges{
  const keys=new Set(changes.map(c=>c.prior?.key));
  const touched=new Set(changes.map(c=>c.prior?.noteKey??c.prior?.key));
  const groups=new Set(changes.map(c=>c.prior?.groupKey));
  const siblings=rows.filter(row=>!keys.has(row.key)&&
    (row.noteKey&&touched.has(row.noteKey)||row.groupKey&&groups.has(row.groupKey)));
  const updated=[...siblings,...changes.flatMap(c=>c.next?[c.next]:[])].map(({key,text,start,end})=>({key,text,start,end}));
  const removed=new Set(base.removed);
  for(const {prior} of changes){
    if(prior?.source)removed.add(prior.source);
    prior?.sources?.forEach(s=>removed.add(s));
  }
  return {...base,notes:[...base.notes.filter(n=>!touched.has(n.key)),...anchorNotes(clips,updated)],removed:[...removed]};
}
