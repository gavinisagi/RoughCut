import {detectPauses} from "./detect.js";
import {buildCuts,mapStageRanges,normalizePlan,recomputeInstance} from "./plan.js";
import type {AnalysisParams,AudioAnalysis,CutPlan} from "./types.js";

type Frames=[number,number];
type Evidence={bounds:Frames; voice:Frames[]; noise:Frames[]};
export type PauseAdvice =
  | {reason:"unavailable"|"unclear"}
  | {reason:"ready"; params:AnalysisParams; floor:number; uncertain:number; windows:Frames[]; evidence:Evidence};

function quantile(values:number[], fraction:number) {
  values.sort((a,b)=>a-b);
  return values[Math.floor((values.length-1)*fraction)];
}
function clamp(value:number,min:number,max:number) {
  return Math.min(max,Math.max(min,value));
}
const MAX_VOICE_ENERGY_LOSS=.005;
const MIN_VOICE_OVERLAP_SEC=.08;
const step=(seconds:number)=>Math.round(seconds*20)/20;

// Compare actual removals after padding, before local protection. Cap isolated
// peaks so a shout cannot buy a large budget for cutting quieter speech.
function selectThreshold(audio:AudioAnalysis,voice:Uint8Array,from:number,to:number,
    floor:number,strong:number,peak:number,timing:Omit<AnalysisParams,"thresholdDb">) {
  const {hopSec:hop,rmsDb}=audio;
  const local={...audio,rmsDb:rmsDb.subarray(from,to),durationSec:(to-from)*hop};
  const power=new Float64Array(to-from+1);
  const background=10**(floor/10);
  for(let i=from;i<to;i++){
    const signal=Math.max(0,10**(Math.min(peak,rmsDb[i])/10)-background);
    power[i-from+1]=power[i-from]+(voice[i]?signal:0);
  }
  const budget=power[to-from]*MAX_VOICE_ENERGY_LOSS;
  const low=Math.max(-60,Math.ceil(floor+3));
  const high=Math.min(-20,Math.floor(strong-Math.max(3,(strong-floor)*.1)));
  for(let thresholdDb=high;thresholdDb>=low;thresholdDb--){
    const params={...timing,thresholdDb};
    const pauses=detectPauses(local,params);
    const cuts=buildCuts(pauses,params,local.durationSec);
    let loss=0;
    for(const {remove:[a,b]} of cuts){
      loss+=power[Math.round(b/hop)]-power[Math.round(a/hop)];
    }
    if(loss<=budget)return thresholdDb;
  }
  return null;
}

// Collect spans once per selection. VAD hangover at room level is not speech.
// A sustained, flat rise or an unexplained non-voice burst gets a local buffer.
function collectEvidence(audio:AudioAnalysis,flags:Uint8Array,from:number,to:number,
    floor:number,strong:number):Evidence|null {
  const {hopSec:hop,rmsDb:db}=audio;
  const voice:Frames[]=[],noise:Frames[]=[];
  const gate=Math.max(floor+6,strong-14);
  const margin=Math.ceil(.5/hop);
  for(let i=from;i<to;){
    if(!(db[i]>=floor+6)){i++;continue;}
    const start=i;
    let low=db[i],high=db[i],count=0;
    while(i<to&&db[i]>=floor+6){
      low=Math.min(low,db[i]);high=Math.max(high,db[i]);
      count+=flags[i];i++;
    }
    if((i-start)*hop>=.1&&high>=gate&&(count===0||(high<strong-6&&high-low<5))){
      noise.push([start-margin,i+margin]);
      continue;
    }
    // Keep an isolated, quieter utterance even if it never reaches the main gate.
    if(high<gate&&high>floor+10&&count*hop>=.2){
      voice.push([start,i]);
      continue;
    }
    for(let k=start;k<i;){
      if(!flags[k]||db[k]<gate){k++;continue;}
      const a=k;
      while(k<i&&flags[k]&&db[k]>=gate)k++;
      if((k-a)*hop>=MIN_VOICE_OVERLAP_SEC)voice.push([a,k]);
    }
  }
  if(voice.length<2)return null;
  return {bounds:[from,to],voice,noise};
}

// Split only where a proposed removal actually overlaps sustained speech.
// Re-run for slider changes so a different threshold can create new cuts.
function safeWindows(audio:AudioAnalysis,params:AnalysisParams,evidence:Evidence) {
  const {hopSec:hop}=audio;
  const windows:Frames[]=[];
  let uncertain=0,vi=0,ni=0;
  const cuts=buildCuts(detectPauses(audio,params),params,audio.durationSec);
  for(const {pause,remove} of cuts){
    let start=Math.round(pause[0]/hop);
    const end=Math.round(pause[1]/hop);
    const [from,to]=evidence.bounds;
    if(start<from||end>to||(from>0&&start===from)||(to<audio.rmsDb.length&&end===to))continue;
    const left=Math.round(remove[0]/hop),right=Math.round(remove[1]/hop);
    const blocked:Frames[]=[];
    while(vi<evidence.voice.length&&evidence.voice[vi][1]<=left)vi++;
    for(let j=vi;j<evidence.voice.length&&evidence.voice[j][0]<right;j++){
      const [a,b]=evidence.voice[j];
      if((Math.min(b,right)-Math.max(a,left))*hop>=MIN_VOICE_OVERLAP_SEC)blocked.push([a,b]);
    }
    while(ni<evidence.noise.length&&evidence.noise[ni][1]<=start)ni++;
    for(let j=ni;j<evidence.noise.length&&evidence.noise[j][0]<end;j++)blocked.push(evidence.noise[j]);
    if(blocked.length)uncertain++;
    for(const [a,b] of blocked.sort((x,y)=>x[0]-y[0])){
      if((a-start)*hop>=params.minSilence-1e-6)windows.push([start,a]);
      start=Math.max(start,b);
    }
    if((end-start)*hop>=params.minSilence-1e-6)windows.push([start,end]);
  }
  return {windows,uncertain};
}

// Frame windows are half-open and use the same clock as the supplied analysis.
export function recommendPauses(audio:AudioAnalysis, voice:Uint8Array|undefined,
    range:[number,number]=[0,audio.durationSec]):PauseAdvice {
  const {hopSec:hop,rmsDb:db}=audio;
  if(!voice || voice.length!==db.length)return {reason:"unavailable"};
  const from=Math.max(0,Math.ceil(range[0]/hop));
  const to=range[1]>=audio.durationSec?db.length:Math.min(db.length,Math.floor(range[1]/hop));
  const room:number[]=[],speech:number[]=[];
  for(let i=from;i<to;i++)(voice[i]?speech:room).push(db[i]);
  if(room.length*hop<.2 || speech.length*hop<.25)return {reason:"unclear"};
  const floor=quantile(room,.8),level=quantile(speech,.35);
  const strong=quantile(speech,.75);
  if(strong-floor<8||quantile(speech,.5)-floor<4||floor>=-23)return {reason:"unclear"};
  const evidence=collectEvidence(audio,voice,from,to,floor,strong);
  if(!evidence)return {reason:"unclear"};

  const short:number[]=[],long:number[]=[],attacks:number[]=[],releases:number[]=[];
  // Use clean, ordinary gaps only for cadence, never as the list of eligible cuts.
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
    if(length<.1||length>3)continue;
    const tail=edge(start-1,-1),head=edge(i,1);
    // Compare 50 ms blocks: ignore the last RMS frame that straddles the next onset.
    const blocks:number[]=[];
    for(let k=start;k+5<=i-1;k+=5){
      blocks.push(quantile(Array.from(db.subarray(k,k+5)),.5));
    }
    const unstable=blocks.some(value=>Math.abs(value-floor)>6);
    if(tail===null||head===null||unstable)continue;
    if(length<.45)short.push(length);
    else long.push(length);
    releases.push(tail);
    attacks.push(head);
  }
  const padAfter=clamp(Math.round(12+(quantile(releases,.5)??0)*30),12,18)/100;
  const padBefore=clamp(Math.round(6+(quantile(attacks,.5)??0)*50),6,12)/100;
  const targetGap=step(clamp(short.length?quantile(short,.6):.3,.25,.4));
  const target=Math.max(targetGap,Math.ceil((padAfter+padBefore)*20-1e-8)/20);
  const minSilence=step(clamp(long.length?quantile(long,.25)*.65:.45,target+.1,.6));
  const timing={targetGap:target,minSilence,padAfter,padBefore};
  const thresholdDb=selectThreshold(audio,voice,from,to,floor,strong,quantile(speech,.99),timing);
  if(thresholdDb===null)return {reason:"unclear"};
  const params={thresholdDb,...timing};
  return {reason:"ready",floor:Math.round(floor),params,evidence,...safeWindows(audio,params,evidence)};
}

export function adaptiveDraft(base:CutPlan,audio:AudioAnalysis,
    advice:Extract<PauseAdvice,{reason:"ready"}>,overrides:Partial<AnalysisParams>,prior=base) {
  const params={...advice.params,...overrides};
  if(params.padAfter+params.padBefore>params.targetGap+1e-8||params.targetGap>params.minSilence)
    return null;
  const rmsDb=new Float32Array(audio.rmsDb.length);
  const {windows}=Object.keys(overrides).length?safeWindows(audio,params,advice.evidence):advice;
  for(const [a,b] of windows)rmsDb.set(audio.rmsDb.subarray(a,b),a);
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

// A confirmed edit joins unrelated source frames. A same-settings recheck
// must validate each pause against the original evidence, not the splice.
export function recheckPauses(plan:CutPlan,params:AnalysisParams,stage:AudioAnalysis,
    source:AudioAnalysis,voice?:Uint8Array){
  const next=recomputeInstance(plan.input,stage,params,plan);
  const confirmed=plan.confirmedStage;
  if(!confirmed||(plan.transcript&&plan.transcript.timingSource!=="whisper")||Object.keys(plan.params).some(k=>
    params[k as keyof AnalysisParams]!==plan.params[k as keyof AnalysisParams]))return next;
  const advice=recommendPauses(source,voice);
  const windows=advice.reason==="ready"?safeWindows(source,params,advice.evidence).windows:undefined;
  const hop=source.hopSec;
  const cuts=next.cuts.filter(c=>{
    if(c.kind!=="pause"||!c.enabled)return true;
    const spans=mapStageRanges(confirmed.sourceKeep,[c.pause]);
    if(spans.length!==1)return false;
    const [start,end]=spans[0];
    if(plan.cuts.some(v=>!v.enabled&&v.pause[0]<c.pause[1]&&c.pause[0]<v.pause[1]))return false;
    // Allow half-frame rounding when mapping a millisecond-aligned join.
    return !windows||windows.some(([a,b])=>start>=a*hop-hop/2-1e-6&&end<=b*hop+hop/2+1e-6);
  });
  return normalizePlan({...next,cuts});
}
