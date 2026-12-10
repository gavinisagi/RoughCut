import {clipEnd,originalParts,type SpeedRange} from "@roughcut/core/pure";
import {validateTrack,type Block} from "./background-track";
import type {Clip} from "./project";

interface Span extends SpeedRange {owner:string; output:number}
export interface RecordingLink {block:Block; spans:Span[]}
const epsilon=1e-7;

// Project each clip through any confirmed rough-cut stage back to its original clock.
function clock(clips:Clip[]):Span[]{
  let output=0;
  return clips.flatMap(c=>c.plan?originalParts(c.plan,c.plan.keepSegments,c.speeds).map(part=>{
    const span={...part,owner:c.captionOrigin??c.id,output};
    output+=(part.end-part.start)/part.rate;
    return span;
  }):[]);
}

export function linkRecording(block:Block,clips:Clip[]):RecordingLink {
  const spans:Span[]=[];
  for(const p of clock(clips)){
    const a=Math.max(block.start,p.output);
    const b=Math.min(clipEnd(block),p.output+(p.end-p.start)/p.rate);
    if(b>a)spans.push({...p,start:p.start+(a-p.output)*p.rate,end:p.start+(b-p.output)*p.rate,output:a});
  }
  return {block,spans};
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

  for(const {block,spans} of links){
    const pieces:Block[]=[];
    for(const p of timeline){
      for(const saved of spans){
        if(p.owner!==saved.owner)continue;
        const a=Math.max(p.start,saved.start),b=Math.min(p.end,saved.end);
        if(b-a<=epsilon)continue;
        const start=p.output+(a-p.start)/p.rate;
        const offset=(block.offset??0)+saved.output-block.start+(a-saved.start)/saved.rate;
        const end=start+(b-a)/p.rate;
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
    }
    result.push(...pieces);
  }
  return result.sort((a,b)=>a.start-b.start);
}
