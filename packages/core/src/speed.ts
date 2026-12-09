import {mapStageRanges} from "./plan.js";
import type {CutPlan} from "./types.js";

export interface SpeedRange {start:number;end:number;rate:number}
export const speeds=[.25,.5,1,1.5,2,4] as const;
export type Interval=[number,number];
export function validateSpeeds(ranges:SpeedRange[]){
  if(!Array.isArray(ranges))throw Error("Invalid speed map");
  let end=0;
  for(const r of ranges){
    if(!r||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<end||r.end<=r.start||!speeds.some(v=>v===r.rate))throw Error("Invalid speed range");
    end=r.end;
  }
}
export function speedParts(keeps:Interval[],speeds:SpeedRange[]=[]):SpeedRange[]{
  const parts:SpeedRange[]=[];
  for(const [a,b] of keeps){
    let start=a;
    for(const range of speeds){
      if(range.end<=start)continue;
      if(range.start>=b)break;
      if(start<range.start)parts.push({start,end:range.start,rate:1});
      start=Math.max(start,range.start);
      const end=Math.min(b,range.end);
      if(end>start)parts.push({start,end,rate:range.rate});
      start=end;
    }
    if(start<b)parts.push({start,end:b,rate:1});
  }
  return parts;
}
export function toOutput(parts:SpeedRange[],source=Infinity){
  return parts.reduce((sum,p)=>sum+Math.max(0,Math.min(p.end,source)-p.start)/p.rate,0);
}
export function toSource(parts:SpeedRange[],time:number){
  for(const p of parts){
    const len=(p.end-p.start)/p.rate;
    if(time<len-1e-9)return p.start+Math.max(0,time)*p.rate;
    time-=len;
  }
  return parts.at(-1)?.end??0;
}
export function setSpeed(map:SpeedRange[],start:number,end:number,rate:number){
  validateSpeeds([{start,end,rate}]);
  const result=map.flatMap(p=>p.end<=start||p.start>=end?[p]:[
    ...(p.start<start?[{...p,end:start}]:[]),...(p.end>end?[{...p,start:end}]:[])]);
  if(rate!==1)result.push({start,end,rate});
  const merged:SpeedRange[]=[];
  for(const p of result.sort((a,b)=>a.start-b.start)){
    const last=merged.at(-1);
    if(last&&last.rate===p.rate&&Math.abs(last.end-p.start)<1e-9)last.end=p.end;
    else merged.push({...p});
  }
  return merged;
}
export function originalParts(plan:CutPlan,ranges:Interval[],map:SpeedRange[]=[]){
  return speedParts(ranges,map).flatMap(p=>plan.confirmedStage?
    mapStageRanges(plan.confirmedStage.sourceKeep,[[p.start,p.end]]).map(([start,end])=>({start,end,rate:p.rate})):[p]);
}
export function clipDuration(clip:{plan?:CutPlan;speeds?:SpeedRange[]}|undefined){
  return clip?.plan?toOutput(speedParts(clip.plan.keepSegments,clip.speeds)):0;
}
