import {t} from "../interface-language";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { circleGeometry, type PresenterCircle, type VisualClip } from "@roughcut/core/pure";

const clamp = (n:number,min=0,max=1) => Math.max(min,Math.min(max,n));
type Props = { width:number; height:number; source?:string; time:number; circle:PresenterCircle;
  onFrameChange?:(f:NonNullable<VisualClip["framing"]>)=>void;cropDrawn?:boolean;mainRate?:number;movieRate?:number;playing?:boolean;onFinish?:()=>void; background?:VisualClip; backgroundTime?:number; onChange?:(c:PresenterCircle)=>void };

export function PresenterCanvas({width,height,source,time,circle,background,backgroundTime,onChange,mainRate=1,movieRate=1,playing=false,onFinish,onFrameChange,cropDrawn=false}:Props) {
  const frameDrag=useRef<{x:number;y:number;f:NonNullable<VisualClip["framing"]>}|null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLImageElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const [revision,refresh] = useState(0);
  const [failed,setFailed] = useState(false);
  const ready = () => refresh(n=>n+1);
  const grip = useRef<{x:number;y:number;mode:"draw"|"crop-move"|"crop-resize"|"move"|"resize";circle:PresenterCircle} | null>(null);
  const url = background && "rcmedia://media/"+encodeURIComponent(background.path);
  useEffect(()=>{setFailed(false);},[url,source]);
  const movieTime=backgroundTime??background?.from??0;
  useEffect(()=>{
    for(const [v,t,rate] of [[head.current,time,mainRate],[movie.current,movieTime,movieRate]] as const){
      if(!v||v.readyState<1)continue;
      if((!playing||!v.seeking)&&Math.abs(v.currentTime-t)>(playing?.09:.015))v.currentTime=t;
      if(rate>0)v.playbackRate=rate;
      if(playing&&rate>0&&v.paused)void v.play().catch(()=>{});
      if((!playing||rate===0)&&!v.paused)v.pause();
    }
  },[time,movieTime,source,url,playing,mainRate,movieRate]);
  useEffect(()=>{
    const c=canvas.current, video=head.current;
    if(!c) return;
    const ctx=c.getContext("2d");
    if(!ctx) return;
    // A cut seeks the source video asynchronously. Keep the last complete
    // composition visible until every layer has a drawable frame.
    if(source && (!video || video.seeking || video.readyState<2 || !video.videoWidth))return;
    if(background?.kind==="video" && (!movie.current || movie.current.seeking ||
      movie.current.readyState<2 || !movie.current.videoWidth))return;
    if(background?.kind==="image" && !still.current?.naturalWidth)return;
    ctx.fillStyle="#101010";ctx.fillRect(0,0,width,height);
    const g=circleGeometry(circle,width,height);
    const line=width/250;
    function outline(x:number,y:number,d:number) {
      ctx!.beginPath();
      if(circle.shape==="square")ctx!.rect(x,y,d,d);
      else ctx!.arc(x+d/2,y+d/2,d/2,0,Math.PI*2);
    }
    function ring(x:number,y:number,d:number) {
      outline(x,y,d);
      ctx!.strokeStyle="white";ctx!.lineWidth=line;ctx!.stroke();
    }
    if(!background) {
      if(video && video.readyState>=2) ctx.drawImage(video,0,0,width,height);
      ring(g.sx,g.sy,g.crop);
      return;
    }
    const bg=background.kind==="image"?still.current:movie.current;
    const w=bg instanceof HTMLImageElement?bg.naturalWidth:bg?.videoWidth;
    const h=bg instanceof HTMLImageElement?bg.naturalHeight:bg?.videoHeight;
    if(bg && w && h) {
      const f=background.framing??{scale:1,x:.5,y:.5};
      const k=Math.min(width/w,height/h)*f.scale;
      ctx.drawImage(bg,(width-w*k)*f.x,(height-h*k)*f.y,w*k,h*k);
    }
    if(video && video.readyState>=2) {
      ctx.save();outline(g.x,g.y,g.size);ctx.clip();
      const kx=video.videoWidth/width,ky=video.videoHeight/height;
      ctx.drawImage(video,g.sx*kx,g.sy*ky,g.crop*kx,g.crop*ky,g.x,g.y,g.size,g.size);ctx.restore();
    }
    if (!onChange) return;
    ring(g.x,g.y,g.size);
    ctx.fillStyle="#ffbf42";ctx.fillRect(g.x+g.size-line*2,g.y+g.size-line*2,line*4,line*4);
  },[width,height,circle,background,revision,source,time,movieTime,onChange]);
  function point(e:PointerEvent<HTMLCanvasElement>) {
    const rect=e.currentTarget.getBoundingClientRect();
    return {x:clamp((e.clientX-rect.left)/rect.width)*width,y:clamp((e.clientY-rect.top)/rect.height)*height};
  }
  function down(e:PointerEvent<HTMLCanvasElement>) {
    if(e.button!==0)return;
    if(onFrameChange){const pos=point(e);frameDrag.current={...pos,f:background?.framing??{x:.5,y:.5,scale:1}};e.currentTarget.setPointerCapture(e.pointerId);return;}
    if(!onChange)return;
    const {x,y}=point(e),g=circleGeometry(circle,width,height);
    let mode:"draw"|"crop-move"|"crop-resize"|"move"|"resize"="draw";
    if(!background&&cropDrawn){
      const dist=Math.hypot(x-g.sx-g.crop/2,y-g.sy-g.crop/2);
      if(Math.abs(dist-g.crop/2)<8*width/e.currentTarget.getBoundingClientRect().width)mode="crop-resize";
      else if(dist<g.crop/2)mode="crop-move";
    }
    if(background) {
      const hit=12*width/e.currentTarget.getBoundingClientRect().width;
      if(Math.hypot(x-g.x-g.size,y-g.y-g.size)<hit) mode="resize";
      else if((circle.shape==="square"?Math.max(Math.abs(x-g.x-g.size/2),Math.abs(y-g.y-g.size/2)):Math.hypot(x-g.x-g.size/2,y-g.y-g.size/2))<=g.size/2+hit) mode="move";
      else return;
    }
    grip.current={x,y,mode,circle};e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<HTMLCanvasElement>) {
    if(onFrameChange&&frameDrag.current){
      const p=point(e),d=frameDrag.current,asset=still.current??movie.current;
      const w=asset instanceof HTMLImageElement?asset.naturalWidth:asset?.videoWidth;
      const h=asset instanceof HTMLImageElement?asset.naturalHeight:asset?.videoHeight;
      if(w&&h){const k=Math.min(width/w,height/h)*d.f.scale;
        onFrameChange({...d.f,x:clamp(d.f.x+(p.x-d.x)/Math.max(1,width-w*k)),y:clamp(d.f.y+(p.y-d.y)/Math.max(1,height-h*k))});}
      return;
    }
    const drag=grip.current;if(!drag || !onChange)return;
    const {x,y}=point(e),g=circleGeometry(drag.circle,width,height),short=Math.min(width,height);
    const dx=x-drag.x,dy=y-drag.y;
    if(drag.mode==="crop-move"||drag.mode==="crop-resize"){
      const cx=g.sx+g.crop/2,cy=g.sy+g.crop/2;
      const d=drag.mode==="crop-resize"?clamp(2*Math.hypot(x-cx,y-cy),short*.03,short):g.crop;
      onChange({...circle,cropSize:d/short,focusX:clamp((cx+(drag.mode==="crop-move"?dx:0)-d/2)/Math.max(1,width-d)),focusY:clamp((cy+(drag.mode==="crop-move"?dy:0)-d/2)/Math.max(1,height-d))});
    }else if(drag.mode==="draw") {
      const diameter=clamp(2*Math.hypot(dx,dy),short*.03,short);
      onChange({...circle,cropSize:diameter/short,focusX:clamp((drag.x-diameter/2)/Math.max(1,width-diameter)),
        focusY:clamp((drag.y-diameter/2)/Math.max(1,height-diameter))});
    } else {
      const size=drag.mode==="resize"?clamp(g.size+(dx+dy)/2,short*.1,short):g.size;
      const left=g.x+(drag.mode==="move"?dx:0),top=g.y+(drag.mode==="move"?dy:0);
      onChange({...circle,size:drag.mode==="move"?drag.circle.size:size/short,x:clamp(left/Math.max(1,width-size)),y:clamp(top/Math.max(1,height-size))});
    }
  }
  return <div className={onChange||onFrameChange?"placement-stage":undefined} style={onChange||onFrameChange?undefined:{width:"100%",height:"100%",background:"black"}}>
    {source&&<video hidden ref={head} src={source} muted preload="auto" onLoadedData={()=>{if(head.current)head.current.currentTime=time;ready();}} onSeeked={ready} onError={()=>setFailed(true)}/>}
    {url && (background?.kind==="image"?<img hidden ref={still} src={url} onLoad={ready} onError={()=>setFailed(true)}/>:
      <video hidden ref={movie} src={url} muted preload="auto" onLoadedData={()=>{if(movie.current)movie.current.currentTime=movieTime;ready();}} onSeeked={ready} onError={()=>setFailed(true)}/>)}
    <canvas data-inset-draggable={!!onChange && !!background} ref={canvas} width={width} height={height} style={onChange||onFrameChange?{width:`min(100%, ${48*width/height}vh)`}:{width:"100%",height:"100%",objectFit:"contain"}} aria-label={!onChange?t("画面编排预览"):background?t("拖动圆窗"):t("圈选人像")} onPointerDown={down} onPointerMove={move}
      onLostPointerCapture={()=>{grip.current=null;frameDrag.current=null;}} onPointerUp={e=>{
        const drag=grip.current,pos=point(e);
        if(drag && (pos.x!==drag.x || pos.y!==drag.y)) move(e);
        grip.current=null;frameDrag.current=null;onFinish?.();
      }}/>
    {failed && <p role="alert">{t("画布无法解码此素材，请更换素材或检查预览代理。")}</p>}
  </div>;
}
