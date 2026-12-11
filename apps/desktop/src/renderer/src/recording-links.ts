import {backgroundParts,toOutput,clipEnd,originalParts,type SpeedRange} from "@roughcut/core/pure";
import {validateTrack,type Block} from "./background-track";
import type {Clip} from "./project";

interface Span extends SpeedRange {owner:string; output:number}
export interface RecordingLink {block:Block; spans:Span[]; mainEnd?:number}
const epsilon=1e-7;

// Project each clip through any confirmed rough-cut stage back to its original clock.
function clock(clips:Clip[],useClipId=false):Span[]{
  let output=0;
  return clips.flatMap(c=>c.plan?originalParts(c.plan,c.plan.keepSegments,c.speeds).map(part=>{
    const span={...part,owner:useClipId?c.id:c.captionOrigin??c.id,output};
    output+=(part.end-part.start)/part.rate;
    return span;
  }):[]);
}

export function linkRecording(block:Block,clips:Clip[]):RecordingLink {
  const spans:Span[]=[];
  const timeline=clock(clips);
  for(const p of timeline){
    const a=Math.max(block.start,p.output);
    const b=Math.min(clipEnd(block),p.output+(p.end-p.start)/p.rate);
    if(b>a)spans.push({...p,start:p.start+(a-p.output)*p.rate,end:p.start+(b-p.output)*p.rate,output:a});
  }
  const last=timeline.at(-1);
  return {block,spans,mainEnd:last?last.output+(last.end-last.start)/last.rate:0};
}

export function checkLinks(links:RecordingLink[]){
  if(!Array.isArray(links))throw Error("录屏关联数据无效");
  const ids=new Set<string>();
  for(const {block,spans} of links){
    validateTrack([block]);
    if(ids.has(block.id)||block.kind!=="video"||!Array.isArray(spans)||spans.some(p=>!p||typeof p.owner!=="string"||
      ![p.start,p.end,p.rate,p.output].every(Number.isFinite)||p.end<=p.start||p.rate<=0))throw Error("录屏关联数据无效");
    ids.add(block.id);
  }
}

export function projectRecordings(track:Block[],links:RecordingLink[],clips:Clip[]):Block[]{
  const independent=track.filter(b=>!b.recordingId);
  const result=[...independent];
  const timeline=clock(clips);
  const reserved=new Set([...independent.map(b=>b.id),...links.map(l=>l.block.id)]);

  for(const {block,spans,mainEnd} of links){
    const pieces:Block[]=[];
    function keepWindow(start:number,end:number,offset:number){
    // An independently placed background owns its existing project window.
    let cursor=start;
    const append=(from:number,to:number)=>{
      if(to-from<=epsilon)return;
      const previous=pieces.at(-1),at=offset+from-start;
      if(previous&&Math.abs(clipEnd(previous)-from)<epsilon&&Math.abs((previous.offset??0)+clipEnd(previous)-previous.start-at)<epsilon){
        previous.visibleDuration=to-previous.start;
      }else {
        let id=block.id;
        if(pieces.length){
          id+="~"+pieces.length;
          while(reserved.has(id))id+="~";
          reserved.add(id);
        }
        pieces.push({...block,recordingId:block.id,id,start:from,offset:at,visibleDuration:to-from});
      }
    };
    for(const obstruction of independent){
      if(obstruction.disabled||clipEnd(obstruction)<=cursor||obstruction.start>=end)continue;
      append(cursor,Math.min(end,obstruction.start));cursor=Math.max(cursor,clipEnd(obstruction));
    }
    append(cursor,end);
    }
    for(const p of timeline){
      for(const saved of spans){
        if(p.owner!==saved.owner)continue;
        const a=Math.max(p.start,saved.start),b=Math.min(p.end,saved.end);
        if(b-a<=epsilon)continue;
        const start=p.output+(a-p.start)/p.rate;
        const offset=(block.offset??0)+saved.output-block.start+(a-saved.start)/saved.rate;
        const end=start+(b-a)/p.rate;
        keepWindow(start,end,offset);
      }
    }
    if(mainEnd!==undefined&&clipEnd(block)>mainEnd){
      const last=timeline.at(-1);
      const end=last?last.output+(last.end-last.start)/last.rate:0;
      const from=Math.max(block.start,mainEnd);
      const start=end+from-mainEnd;
      keepWindow(start,start+clipEnd(block)-from,(block.offset??0)+from-block.start);
    }
    result.push(...pieces);
  }
  return result.sort((a,b)=>a.start-b.start);
}

// Find the audio removed by the edit on the pre-edit project clock.
export function rippleBackgroundVideo(before:import("./project").Project, clips:Clip[]){
  const next=clock(clips,true);
  const removed:[number,number][]=[];
  for(const span of clock(before.clips,true)){
    let cursor=span.start;
    const surviving=next.filter(p=>p.owner===span.owner&&p.end>span.start&&p.start<span.end)
      .sort((a,b)=>a.start-b.start);
    const time=(source:number)=>span.output+(source-span.start)/span.rate;
    for(const p of surviving){
      if(p.start>cursor+epsilon)removed.push([time(cursor),time(p.start)]);
      cursor=Math.max(cursor,Math.min(span.end,p.end));
    }
    if(cursor<span.end-epsilon)removed.push([time(cursor),time(span.end)]);
  }
  if(!removed.length)return {backgrounds:before.backgrounds,recordingLinks:before.recordingLinks};
  const ripple=(t:number)=>t-removed.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(t,b)-a),0);
  const backgrounds=before.backgrounds.flatMap(block=>{
    if(block.kind!=="video")return [block];
    const end=clipEnd(block);
    const duration=ripple(end)-ripple(block.start);
    if(duration<=epsilon)return [];
    const parts=backgroundParts(block);
    const cuts=[...(block.cuts??[])];
    for(const [a,b] of removed){
      if(a>=end||b<=block.start)continue;
      const left=Math.max(a,block.start)-block.start+(block.offset??0);
      const right=Math.min(b,end)-block.start+(block.offset??0);
      let elapsed=0;
      for(const part of parts){
        const from=elapsed;
        elapsed+=(part.end-part.start)/part.rate;
        const lo=Math.max(left,from),hi=Math.min(right,elapsed);
        if(hi-lo>epsilon)cuts.push([part.start+(lo-from)*part.rate,part.start+(hi-from)*part.rate]);
      }
    }
    const merged:[number,number][]=[];
    for(const [a,b] of cuts.sort((x,y)=>x[0]-y[0])){
      const last=merged.at(-1);
      if(last&&a<=last[1]+epsilon)last[1]=Math.max(last[1],b);
      else merged.push([a,b]);
    }
    const edited={...block,cuts:merged.length?merged:undefined,start:ripple(block.start),visibleDuration:duration};
    return [{...edited,offset:Math.min(block.offset??0,toOutput(backgroundParts(edited)))}];
  }).sort((a,b)=>a.start-b.start);
  validateTrack(backgrounds);
  return {backgrounds,recordingLinks:before.recordingLinks&&backgrounds.filter(b=>b.recordingId).map(b=>linkRecording(b,clips))};
}
