import {clipDuration,originalParts,toSource,type SpeedRange} from "@roughcut/core/pure";
import {useEffect,useRef,useState} from "react";
import type {CutPlan,MediaInfo} from "@roughcut/core/pure";

type StripData={images:ImageBitmap[];interval:number;peaks?:Float32Array;hop:number;level:string};
interface Overview {data:StripData;listeners:Set<()=>void>;pending:Promise<void>}
const cache=new WeakMap<MediaInfo,Overview>();
export function prepareOverview(media:MediaInfo){
  const cached=cache.get(media);if(cached)return cached;
  const entry:Overview={data:{images:[],interval:1,hop:.01,level:"pending"},listeners:new Set(),pending:Promise.resolve()};
  cache.set(media,entry);
  entry.pending=(async()=>{
    for(const level of ["wave","coarse","detail"] as const){
      if(level==="wave"?!media.audio:!media.video)continue;
      try{
        const result=await window.roughcut.trackOverview(media.path,level);
        if(level==="wave")entry.data={...entry.data,peaks:result.peaks,hop:result.hop,level};
        else {
          const images=await Promise.all(result.frames.map(bytes=>createImageBitmap(new Blob([new Uint8Array(bytes)],{type:"image/jpeg"}))));
          entry.data={...entry.data,images,interval:result.interval,level};
        }
        entry.listeners.forEach(notify=>notify());
      }catch{ /* Keep earlier levels visible if an enrichment fails. */ }
    }
  })();
  return entry;
}

export function TrackStrip({media,plan,speeds,left,scroll,width,scale}:{
  media:MediaInfo;plan?:CutPlan;speeds?:SpeedRange[];left:number;scroll:number;width:number;scale:number
}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [data,setData]=useState<StripData>();
  const duration=plan?clipDuration({plan,speeds}):media.durationSec;
  const begin=Math.max(0,Math.floor(scroll-left));
  const size=Math.max(0,Math.ceil(Math.min(duration*scale,scroll+width-left)-begin));
  const visible=size>0;
  useEffect(()=>{
    if(!visible)return;
    const entry=prepareOverview(media);
    const refresh=()=>setData(entry.data);
    refresh();entry.listeners.add(refresh);
    return ()=>{entry.listeners.delete(refresh);};
  },[media,visible]);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas?.getContext("2d");
    if(!canvas||!ctx||!data||!visible)return;
    const h=98,ratio=window.devicePixelRatio||1;
    canvas.width=Math.ceil(size*ratio);canvas.height=Math.ceil(h*ratio);
    ctx.scale(ratio,ratio);
    const filmHeight=media.audio?40:h;
    const ranges = plan?originalParts(plan,plan.keepSegments,speeds):[{start:0,end:duration,rate:1}];
    if(data.images.length){
      const frame=data.images[0];
      const tile=Math.max(1,Math.round(filmHeight*frame.width/frame.height));
      for(let x=Math.floor(begin/tile)*tile;x<begin+size;x+=tile){
        const t=Math.min(duration,(x+tile/2)/scale);
        const source=toSource(ranges,t);
        const index=Math.min(data.images.length-1,Math.floor(source/data.interval));
        ctx.drawImage(data.images[index],x-begin,0,tile,filmHeight);
      }
    }
    const peaks=data.peaks;
    if(peaks){
      const top=media.video?filmHeight:0,mid=(top+h)/2;
      ctx.fillStyle="#13171e";ctx.fillRect(0,top,size,h-top);
      ctx.fillStyle="#4ee0ca";
      let elapsed=0;
      for(const {start:a,end:b,rate} of ranges){
        const from=Math.max(begin,Math.floor(elapsed*scale)),to=Math.min(begin+size,Math.ceil((elapsed+(b-a)/rate)*scale));
        for(let x=from;x<to;x++){
          const first=Math.max(0,Math.floor(Math.max(a,a+(x/scale-elapsed)*rate)/data.hop));
          const end=Math.min(peaks.length/2,Math.max(first+1,Math.ceil(Math.min(b,a+((x+1)/scale-elapsed)*rate)/data.hop)));
          let lo=0,hi=0;
          for(let f=first;f<end;f++){lo=Math.min(lo,peaks[f*2]);hi=Math.max(hi,peaks[f*2+1]);}
          ctx.fillRect(x-begin,mid-hi*(h-top)/2,1,Math.max(1,(hi-lo)*(h-top)/2));
        }
        elapsed+=(b-a)/rate;
      }
    }
    canvas.dataset.level=data.level;
    if(data.images.length||(!media.video&&data.peaks))canvas.dataset.ready="true";
  },[data,visible,media,plan,speeds,begin,size,scale,duration]);
  return visible?<canvas ref={ref} className="track-strip" aria-hidden="true" style={{left:begin,width:size,height:98}}/>:null;
}
