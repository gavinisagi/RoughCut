import {originalParts} from "@roughcut/core/pure";
import {type MediaInfo} from "@roughcut/core/pure";
import {project,type Project} from "./project";

/** Original-source intervals in final playback order, including simple splits. */
export function trackParts(p:Pick<Project,"assets"|"clips">){
  let offset=0;
  return p.clips.flatMap(clip=>{
    const media=p.assets.find(a=>a.id===clip.asset)?.media;
    if(!media)return [];
    const plan=clip.plan;
    const ranges=plan?originalParts(plan,plan.keepSegments,clip.speeds):[{start:0,end:media.durationSec,rate:1}];
    return ranges.map(({start:a,end:b,rate})=>{
      const part={clip:clip.id,media,a,b,offset,rate};
      offset+=(b-a)/rate;
      return part;
    });
  });
}
export type Part=ReturnType<typeof trackParts>[number];
export function isJoin(left:Part|undefined,right:Part){
  return !!left && (left.media.path!==right.media.path || Math.abs(left.b-right.a)>.0005);
}
type Wave={peaks?:Float32Array;hop:number};
const waves=new WeakMap<MediaInfo,Wave>();
const pending=new WeakMap<MediaInfo,Promise<void>>();
export async function prepareSeams(p:Project){
  await Promise.all(p.assets.filter(a=>a.media.audio&&p.clips.some(c=>c.asset===a.id)).map(({media})=>{
    if(!pending.has(media))pending.set(media,window.roughcut.trackOverview(media.path,"wave")
      .then(w=>{waves.set(media,w);}).catch(e=>{pending.delete(media);throw e;}));
    return pending.get(media);
  }));
}
// Median voiced peak over the nearest 180 ms resists clicks and ignores room tone.
function voiced(part:Part,head:boolean){
  const wave=waves.get(part.media);
  if(!wave?.peaks)return 0;
  const from=head?part.a:Math.max(part.a,part.b-.18);
  const to=head?Math.min(part.a+.18,part.b):part.b;
  const values:number[]=[];
  for(let i=Math.ceil(from/wave.hop);i*wave.hop<to;i++){
    const peak=Math.max(Math.abs(wave.peaks[2*i]),Math.abs(wave.peaks[2*i+1]));
    if(peak>.025)values.push(peak);
  }
  return values.sort((a,b)=>a-b)[Math.floor(values.length/2)]??0;
}
export type Envelope=[number,number][];
export function envelopes(parts:Part[],enabled:boolean):Envelope[]{
  const curves:Envelope[]=parts.map(()=>[]);
  if(!enabled)return curves;
  for(let i=1;i<parts.length;i++){
    const l=parts[i-1],r=parts[i];
    if(!isJoin(l,r))continue;
    const left=voiced(l,false),right=voiced(r,true);
    const level=(a:number,b:number)=>a&&b&&a>b*1.41?Math.max(.5,b/a):1;
    const tail=Math.min(.18,(l.b-l.a)/2),head=Math.min(.18,(r.b-r.a)/2);
    curves[i-1].push([l.b-tail,1],[l.b-Math.min(.005,tail/2),level(left,right)],[l.b,0]);
    curves[i].push([r.a,0],[r.a+Math.min(.005,head/2),level(right,left)],[r.a+head,1]);
  }
  return curves;
}
export async function clipEnvelopes(id:string|undefined,p=project.getState()){
  if(!p.smoothSeams)return undefined;
  await prepareSeams(p);
  const parts=trackParts(p),curves=envelopes(parts,true);
  return parts.flatMap((part,i)=>part.clip===id?[curves[i].map(([t,g]):[number,number]=>[t-part.a,g])]:[]);
}
export function scheduleGain(param:AudioParam,curve:Envelope,from:number,to:number,when:number,rate=1){
  let gain=1;
  for(let i=0;i<curve.length;i++){
    const [t,g]=curve[i];
    if(t<=from){gain=g;continue;}
    if(i>0){const [prev,v]=curve[i-1];gain=v+(g-v)*(from-prev)/(t-prev);}
    break;
  }
  param.setValueAtTime(Math.max(0,Math.min(1,gain)),when);
  for(const [t,g] of curve)if(t>from&&t<=to)param.linearRampToValueAtTime(g,when+(t-from)/rate);
}
