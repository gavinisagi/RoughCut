import {useEffect,useRef,useState} from "react";
import type {CutPlan,MediaInfo} from "@roughcut/core/pure";
import {sourceTime} from "../stage-time";
import {mapStageRanges} from "@roughcut/core/pure";

async function load(media:MediaInfo) {
  const {frames,...data}=await window.roughcut.trackOverview(media.path);
  const images=await Promise.all(frames.map(bytes=>createImageBitmap(new Blob([new Uint8Array(bytes)],{type:"image/jpeg"}))));
  return {...data,images};
}
const cache=new WeakMap<MediaInfo,ReturnType<typeof load>>();

export function TrackStrip({media,plan,left,scroll,width,scale}:{
  media:MediaInfo;plan?:CutPlan;left:number;scroll:number;width:number;scale:number
}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [data,setData]=useState<Awaited<ReturnType<typeof load>>>();
  const duration=plan?.stats.outputDuration??media.durationSec;
  const begin=Math.max(0,Math.floor(scroll-left));
  const size=Math.max(0,Math.ceil(Math.min(duration*scale,scroll+width-left)-begin));
  const visible=size>0;
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    let pending=cache.get(media);
    if(!pending){pending=load(media);cache.set(media,pending);}
    pending.then(d=>{if(active)setData(d);},()=>{cache.delete(media);});
    return ()=>{active=false;};
  },[media,visible]);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas?.getContext("2d");
    if(!canvas||!ctx||!data||!visible)return;
    const h=56,ratio=window.devicePixelRatio||1;
    canvas.width=Math.ceil(size*ratio);canvas.height=Math.ceil(h*ratio);
    ctx.scale(ratio,ratio);
    const filmHeight=media.audio?38:h;
    const ranges = plan?.confirmedStage ? mapStageRanges(plan.confirmedStage.sourceKeep,plan.keepSegments) : plan?.keepSegments ?? [[0,duration] as [number,number]];
    if(data.images.length){
      const frame=data.images[0];
      const tile=Math.max(1,Math.round(filmHeight*frame.width/frame.height));
      for(let x=Math.floor(begin/tile)*tile;x<begin+size;x+=tile){
        const t=Math.min(duration,(x+tile/2)/scale);
        const source=sourceTime(ranges,t);
        const index=Math.min(data.images.length-1,Math.floor(source/data.interval));
        ctx.drawImage(data.images[index],x-begin,0,tile,filmHeight);
      }
    }
    const peaks=data.peaks;
    if(peaks){
      const top=media.video?filmHeight:0,mid=(top+h)/2;
      ctx.fillStyle="#132a2a";ctx.fillRect(0,top,size,h-top);
      ctx.fillStyle="#4ee0ca";
      let elapsed=0;
      for(const [a,b] of ranges){
        const from=Math.max(begin,Math.floor(elapsed*scale)),to=Math.min(begin+size,Math.ceil((elapsed+b-a)*scale));
        for(let x=from;x<to;x++){
          const first=Math.max(0,Math.floor(Math.max(a,a+x/scale-elapsed)/data.hop));
          const end=Math.min(peaks.length/2,Math.max(first+1,Math.ceil(Math.min(b,a+(x+1)/scale-elapsed)/data.hop)));
          let lo=0,hi=0;
          for(let f=first;f<end;f++){lo=Math.min(lo,peaks[f*2]);hi=Math.max(hi,peaks[f*2+1]);}
          ctx.fillRect(x-begin,mid-hi*(h-top)/2,1,Math.max(1,(hi-lo)*(h-top)/2));
        }
        elapsed+=b-a;
      }
    }
    canvas.dataset.ready="true";
  },[data,visible,media,plan,begin,size,scale,duration]);
  return visible?<canvas ref={ref} className="track-strip" aria-hidden="true" style={{left:begin,width:size,height:56}}/>:null;
}
