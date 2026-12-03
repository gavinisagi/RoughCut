import { useEffect, useRef, useState, type PointerEvent } from "react";
import { circleGeometry, type PresenterCircle, type VisualClip } from "@roughcut/core/pure";

const clamp = (n:number,min=0,max=1) => Math.max(min,Math.min(max,n));
type Props = { width:number; height:number; source:string; time:number; circle:PresenterCircle;
  background?:VisualClip; backgroundTime?:number; onChange?:(c:PresenterCircle)=>void };

export function PresenterCanvas({width,height,source,time,circle,background,backgroundTime,onChange}:Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLImageElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const [revision,refresh] = useState(0);
  const [failed,setFailed] = useState(false);
  const ready = () => refresh(n=>n+1);
  const grip = useRef<{x:number;y:number;mode:"draw"|"move"|"resize";circle:PresenterCircle} | null>(null);
  const url = background && "rcmedia://media/"+encodeURIComponent(background.path);
  useEffect(()=>{setFailed(false);},[url,source]);
  useEffect(()=>{
    const v=head.current;
    if(v && v.readyState>=1) v.currentTime=time;
  },[source,time]);
  const movieTime = backgroundTime ?? background?.from ?? 0;
  useEffect(()=>{
    if(movie.current && movie.current.readyState>=1) movie.current.currentTime=movieTime;
  },[url,movieTime]);
  useEffect(()=>{
    const c=canvas.current, video=head.current;
    if(!c || !video) return;
    const ctx=c.getContext("2d");
    if(!ctx) return;
    ctx.fillStyle="#101010";ctx.fillRect(0,0,width,height);
    const g=circleGeometry(circle,width,height);
    const line=width/250;
    function ring(x:number,y:number,d:number) {
      ctx!.beginPath();ctx!.arc(x+d/2,y+d/2,d/2,0,Math.PI*2);
      ctx!.strokeStyle="white";ctx!.lineWidth=line;ctx!.stroke();
    }
    if(!background) {
      if(video.readyState>=2) ctx.drawImage(video,0,0,width,height);
      ring(g.sx,g.sy,g.crop);
      return;
    }
    const bg=background.kind==="image"?still.current:movie.current;
    const w=bg instanceof HTMLImageElement?bg.naturalWidth:bg?.videoWidth;
    const h=bg instanceof HTMLImageElement?bg.naturalHeight:bg?.videoHeight;
    if(bg && w && h) {
      const k=Math.min(width/w,height/h);
      ctx.drawImage(bg,(width-w*k)/2,(height-h*k)/2,w*k,h*k);
    }
    if(video.readyState>=2) {
      ctx.save();ctx.beginPath();ctx.arc(g.x+g.size/2,g.y+g.size/2,g.size/2,0,2*Math.PI);ctx.clip();
      const kx=video.videoWidth/width,ky=video.videoHeight/height;
      ctx.drawImage(video,g.sx*kx,g.sy*ky,g.crop*kx,g.crop*ky,g.x,g.y,g.size,g.size);ctx.restore();
    }
    if (!onChange) return;
    ring(g.x,g.y,g.size);
    ctx.fillStyle="#ffbf42";ctx.fillRect(g.x+g.size-line*2,g.y+g.size-line*2,line*4,line*4);
  },[width,height,circle,background,revision,source,time,onChange]);
  function point(e:PointerEvent<HTMLCanvasElement>) {
    const rect=e.currentTarget.getBoundingClientRect();
    return {x:clamp((e.clientX-rect.left)/rect.width)*width,y:clamp((e.clientY-rect.top)/rect.height)*height};
  }
  function down(e:PointerEvent<HTMLCanvasElement>) {
    if(!onChange || e.button!==0) return;
    const {x,y}=point(e),g=circleGeometry(circle,width,height);
    let mode:"draw"|"move"|"resize"="draw";
    if(background) {
      const hit=12*width/e.currentTarget.getBoundingClientRect().width;
      if(Math.hypot(x-g.x-g.size,y-g.y-g.size)<hit) mode="resize";
      else if(Math.hypot(x-g.x-g.size/2,y-g.y-g.size/2)<=g.size/2+hit) mode="move";
      else return;
    }
    grip.current={x,y,mode,circle};e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<HTMLCanvasElement>) {
    const drag=grip.current;if(!drag || !onChange)return;
    const {x,y}=point(e),g=circleGeometry(drag.circle,width,height),short=Math.min(width,height);
    const dx=x-drag.x,dy=y-drag.y;
    if(drag.mode==="draw") {
      const diameter=clamp(2*Math.hypot(dx,dy),short*.03,short);
      onChange({...circle,cropSize:diameter/short,focusX:clamp((drag.x-diameter/2)/Math.max(1,width-diameter)),
        focusY:clamp((drag.y-diameter/2)/Math.max(1,height-diameter))});
    } else {
      const size=drag.mode==="resize"?clamp(g.size+(dx+dy)/2,short*.1,short):g.size;
      const left=g.x+(drag.mode==="move"?dx:0),top=g.y+(drag.mode==="move"?dy:0);
      onChange({...circle,size:drag.mode==="move"?drag.circle.size:size/short,x:clamp(left/Math.max(1,width-size)),y:clamp(top/Math.max(1,height-size))});
    }
  }
  return <div className={onChange?"placement-stage":undefined} style={onChange?undefined:{width:"100%",height:"100%",background:"black"}}>
    <video hidden ref={head} src={source} muted preload="auto" onLoadedData={()=>{if(head.current)head.current.currentTime=time;ready();}} onSeeked={ready} onError={()=>setFailed(true)}/>
    {url && (background?.kind==="image"?<img hidden ref={still} src={url} onLoad={ready} onError={()=>setFailed(true)}/>:
      <video hidden ref={movie} src={url} muted preload="auto" onLoadedData={()=>{if(movie.current)movie.current.currentTime=movieTime;ready();}} onSeeked={ready} onError={()=>setFailed(true)}/>)}
    <canvas ref={canvas} width={width} height={height} style={onChange?{width:`min(100%, ${48*width/height}vh)`}:{width:"100%",height:"100%",objectFit:"contain"}} aria-label={!onChange?"画面编排预览":background?"拖动圆窗":"圈选人像"} onPointerDown={down} onPointerMove={move}
      onLostPointerCapture={()=>{grip.current=null;}} onPointerUp={e=>{
        const drag=grip.current,pos=point(e);
        if(drag && (pos.x!==drag.x || pos.y!==drag.y)) move(e);
        grip.current=null;
      }}/>
    {failed && <p role="alert">画布无法解码此素材，请更换素材或检查预览代理。</p>}
  </div>;
}
