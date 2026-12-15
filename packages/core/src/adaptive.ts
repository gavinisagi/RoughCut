import {normalizePlan,recomputeInstance} from "./plan.js";
import type {AnalysisParams,AudioAnalysis,CutPlan} from "./types.js";

export type PauseAdvice =
  | {reason:"unavailable"|"unclear"}
  | {reason:"ready"; params:AnalysisParams; floor:number; uncertain:number; windows:[number,number][]};

function quantile(values:number[], fraction:number) {
  values.sort((a,b)=>a-b);
  return values[Math.floor((values.length-1)*fraction)];
}
function clamp(value:number,min:number,max:number) {
  return Math.min(max,Math.max(min,value));
}
const step=(seconds:number)=>Math.round(seconds*20)/20;

// Frame windows are half-open and use the same clock as the supplied analysis.
export function recommendPauses(audio:AudioAnalysis, voice:Uint8Array|undefined,
    range:[number,number]=[0,audio.durationSec]):PauseAdvice {
  const {hopSec:hop,rmsDb:db}=audio;
  if(!voice || voice.length!==db.length)return {reason:"unavailable"};
  const from=Math.max(0,Math.ceil(range[0]/hop));
  const to=Math.min(db.length,Math.floor(range[1]/hop));
  const room:number[]=[],speech:number[]=[];
  for(let i=from;i<to;i++)(voice[i]?speech:room).push(db[i]);
  if(room.length*hop<.2 || speech.length*hop<.25)return {reason:"unclear"};
  const floor=quantile(room,.8),level=quantile(speech,.35);
  if(level-floor<8 || floor>=-23)return {reason:"unclear"};
  const thresholdDb=clamp(Math.round(floor+(level-floor)*.35),-60,-20);
  if(thresholdDb>=level-2)return {reason:"unclear"};

  const short:number[]=[],long:number[]=[],attacks:number[]=[],releases:number[]=[];
  const windows:[number,number][]=[];
  let uncertain=0;
  // Require sustained voice at both edges. A VAD hangover protects quiet endings.
  const edge=(i:number,dir:number)=>{
    let count=0, above=0, delay=0, peak=-100;
    for(;i>=from && i<to && count*hop<.35 && voice[i];i+=dir){
      peak=Math.max(peak,db[i]);
      if(db[i]>floor+6) above++;
      if(!above)delay++;
      count++;
    }
    return above*hop>=.06 && peak>=Math.max(floor+10,level-6) ? delay*hop : null;
  }
  for(let i=from;i<to;){
    if(voice[i]){i++;continue;}
    const start=i;
    while(i<to&&!voice[i])i++;
    if(start===from||i===to)continue;
    const length=(i-start)*hop;
    const tail=edge(start-1,-1),head=edge(i,1);
    // Compare 50 ms blocks: ignore the last RMS frame that straddles the next onset.
    const blocks:number[]=[];
    for(let k=start;k+5<=i-1;k+=5){
      blocks.push(quantile(Array.from(db.subarray(k,k+5)),.5));
    }
    const unstable=blocks.some(value=>Math.abs(value-floor)>6);
    if(tail===null||head===null||unstable||length>3){
      if(length>=.2)uncertain++;
      continue;
    }
    if(length<.1)continue;
    if(length<.45)short.push(length);
    else long.push(length);
    releases.push(tail);
    attacks.push(head);
    windows.push([start,i]);
  }
  if(!windows.length)return {reason:"unclear"};
  const padAfter=clamp(Math.round(12+quantile(releases,.5)*30),12,18)/100;
  const padBefore=clamp(Math.round(6+quantile(attacks,.5)*50),6,12)/100;
  const targetGap=step(clamp(short.length?quantile(short,.6):.3,.25,.4));
  const target=Math.max(targetGap,Math.ceil((padAfter+padBefore)*20-1e-8)/20);
  const minSilence=step(clamp(long.length?quantile(long,.25)*.65:.45,target+.1,.6));
  return {reason:"ready",floor:Math.round(floor),uncertain,windows,
    params:{thresholdDb,targetGap:target,minSilence,padAfter,padBefore}};
}

export function adaptiveDraft(base:CutPlan,audio:AudioAnalysis,
    advice:Extract<PauseAdvice,{reason:"ready"}>,overrides:Partial<AnalysisParams>,prior=base) {
  const params={...advice.params,...overrides};
  if(params.padAfter+params.padBefore>params.targetGap+1e-8||params.targetGap>params.minSilence)
    return null;
  const rmsDb=new Float32Array(audio.rmsDb.length);
  for(const [a,b] of advice.windows)rmsDb.set(audio.rmsDb.subarray(a,b),a);
  const plan=recomputeInstance(base.input,{...audio,rmsDb},params,base);
  // A changed threshold can move the bounds of a vetoed pause.
  const vetoes=prior.cuts.filter(c=>c.kind==="pause"&&!c.enabled);
  const cuts=plan.cuts.map(c=>{
    if(c.kind!=="pause")return c;
    const protectedGap=vetoes.some(v=>v.pause[0]<c.pause[1]&&c.pause[0]<v.pause[1]);
    return protectedGap?{...c,enabled:false}:c;
  });
  return normalizePlan({...plan,cuts});
}
