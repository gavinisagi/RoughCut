import {batch,runBatch} from "../batch-edit";
import {useEffect,useRef,useState,type DragEvent} from "react";
import {instanceSourceTime} from "@roughcut/core/pure";
import {project} from "../project";
import {addAssets,insertClips,moveClip,perform,relink,removeLibraryAssets,removeClip,renderTrack,selectClip,splitClip} from "../project-actions";
import {useStore} from "../store";
import {basename,fmtTime} from "../util";

import {TrackStrip} from "./TrackStrip";
export function ProjectTrack({dragAssets}:{dragAssets:string[]}) {
  const {assets,clips,selected}=project();
  const {selection,rows,running,params,action}=batch();
  const picked=selection??(selected?[selected]:[]);
  const anchor=useRef<string|null>(null);
  function single(id:string) {
    batch.setState({selection:null});
    anchor.current=id;
    if(id!==project.getState().selected)return selectClip(id);
    return Promise.resolve();
  }
  function chooseClip(id:string,range:boolean) {
    const pivot=anchor.current && picked.includes(anchor.current) ? anchor.current : selected??id;
    const a=clips.findIndex(c=>c.id===pivot), b=clips.findIndex(c=>c.id===id);
    const next=range && a>=0 ? clips.slice(Math.min(a,b),Math.max(a,b)+1).map(c=>c.id)
      : picked.includes(id)?picked.filter(v=>v!==id):[...picked,id];
    if(!range)anchor.current=id;
    if(next.length===1){perform(single(next[0]));return;}
    useStore.getState().stopPlayback();
    batch.setState({selection:next});
  }
  const dragged=assets.filter(a=>dragAssets.includes(a.id));
  const dragDuration=dragged.reduce((sum,a)=>sum+a.media.durationSec,0);
  const viewport=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(800);
  const [scroll,setScroll]=useState(0);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(1,entry.contentRect.width)));
    observer.observe(viewport.current!);
    return ()=>observer.disconnect();
  },[]);
  const [pixelsPerSecond,setScale]=useState(24);
  const zoomAnchor=useRef<{time:number;x:number}|null>(null);
  useEffect(()=>{
    const el=viewport.current!;
    const wheel=(e:WheelEvent)=>{
      if(!e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      e.preventDefault();
      const x=e.clientX-el.getBoundingClientRect().left;
      zoomAnchor.current={time:(el.scrollLeft+x)/pixelsPerSecond,x};
      const delta=e.deltaMode===1?e.deltaY*16:e.deltaY;
      setScale(Math.max(1,Math.min(1200,pixelsPerSecond*Math.exp(-Math.max(-180,Math.min(180,delta))*.008))));
    };
    el.addEventListener("wheel",wheel,{passive:false});
    return ()=>el.removeEventListener("wheel",wheel);
  },[pixelsPerSecond]);
  useEffect(()=>{
    const anchor=zoomAnchor.current;
    if(anchor)viewport.current!.scrollLeft=Math.max(0,anchor.time*pixelsPerSecond-anchor.x);
    zoomAnchor.current=null;
  },[pixelsPerSecond]);
  const tick=[.1,.2,.5,1,2,5,10,20,30,60,120].find(t=>t*pixelsPerSecond>=65)??120;
  const firstTick=Math.floor(scroll/pixelsPerSecond/tick)*tick;
  const sourceTime=useStore(s=>s.playhead);
  const busy=useStore(s=>!!s.loading);
  const [caret,setCaret]=useState<string|null>(null);
  const [preview,setPreview]=useState("");
  const drag=(e:DragEvent,kind:string,id:string)=>e.dataTransfer.setData("roughcut/"+kind,id);
  useEffect(()=>{
    const clear=()=>setCaret(null);
    window.addEventListener("dragend",clear);
    return ()=>window.removeEventListener("dragend",clear);
  },[]);
  function drop(e:DragEvent,before?:string){
    e.preventDefault();e.stopPropagation();setCaret(null);if(busy)return;
    const asset=e.dataTransfer.getData("roughcut/assets"),clip=e.dataTransfer.getData("roughcut/clip");
    if(asset) {
      try {
        const ids:unknown=JSON.parse(asset);
        if(Array.isArray(ids) && ids.every(id=>typeof id==="string")) perform(insertClips(ids,before));
      } catch { /* Ignore unrelated external drag data. */ }
    } else if(clip) moveClip(clip,before);
  }
  const durations=clips.map(c=>c.plan?.stats.outputDuration??assets.find(a=>a.id===c.asset)!.media.durationSec);
  const total=durations.reduce((sum,d)=>sum+d,0);
  const caretIndex=clips.findIndex(c=>c.id===caret);
  const insertion=caretIndex<0?total:durations.slice(0,caretIndex).reduce((sum,d)=>sum+d,0);
  const selectedIndex=clips.findIndex(c=>c.id===selected);
  const currentPlan=clips[selectedIndex]?.plan;
  const offset=currentPlan?.keepSegments.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(b,sourceTime)-a),0)??0;
  const cursor=durations.slice(0,Math.max(0,selectedIndex)).reduce((sum,d)=>sum+d,0)+offset;
  const canSplit=!selection && !!currentPlan && offset>.001 && offset<currentPlan.stats.outputDuration-.001 && !busy;
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="b" && canSplit && selected && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)){
        e.preventDefault();perform(splitClip(selected,offset));
      }
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[selected,offset,canSplit]);
  async function locate(x:number) {
    if(busy || !clips.length)return;
    const el=viewport.current!;
    let time=Math.max(0,Math.min(total,(x-el.getBoundingClientRect().left+el.scrollLeft)/pixelsPerSecond));
    let i=0;
    while(i<clips.length-1 && time>=durations[i])time-=durations[i++];
    const clip=clips[i];
    if(!clip.plan)return;
    await single(clip.id);
    if(project.getState().selected===clip.id)useStore.getState().seek(instanceSourceTime(clip.plan,time));
  }
  let end=0;
  return <section className="project-dock" data-multiselect={!!selection}>
    <div className="project-row"><strong title="⌘/Ctrl 单击多选，Shift 单击连续选择">主轨道 · 已选 {picked.length} 段</strong><div ref={viewport} onScroll={e=>setScroll(e.currentTarget.scrollLeft)} className="track-clips" onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setCaret(null);}} onDragOver={e=>{e.preventDefault();if(e.target===e.currentTarget)setCaret("end");}} onDrop={e=>drop(e)} onDragEnd={()=>setCaret(null)}>
    <div className="track-sheet" style={{backgroundSize:(tick*pixelsPerSecond)+"px 100%",width:Math.max(180,total*pixelsPerSecond,(caret?insertion+dragDuration:0)*pixelsPerSecond)}}
      onDragOver={e=>{if(e.target===e.currentTarget){e.preventDefault();setCaret("end");}}}>
    <div className="track-ruler" title="点击或拖动定位 · 滚轮缩放" aria-label={"每格 "+tick+" 秒"}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);perform(locate(e.clientX));}}
      onPointerMove={e=>{if(e.buttons===1)perform(locate(e.clientX));}} onPointerUp={e=>perform(locate(e.clientX))}>
      {Array.from({length:Math.ceil(width/(tick*pixelsPerSecond))+2},(_,i)=>Number((firstTick+tick*i).toFixed(2))).map(t=><b key={t} style={{left:t*pixelsPerSecond}}>{t}s</b>)}
    </div>
    {caret && <div className="track-insertion" style={{left:insertion*pixelsPerSecond}}/>}
    {!!clips.length && <div className="track-playhead" style={{left:cursor*pixelsPerSecond}}/>}
    {clips.map((c,i)=>{
      const a=assets.find(a=>a.id===c.asset)!;
      const start=end;end+=c.plan?.stats.outputDuration??a.media.durationSec;
      const edge=(e:DragEvent)=>e.clientX>e.currentTarget.getBoundingClientRect().left+e.currentTarget.clientWidth/2?clips[i+1]?.id:c.id;
      return <button title={basename(a.media.path)+" · "+fmtTime(end-start)} style={{width:Math.max(1,(end-start)*pixelsPerSecond),left:start*pixelsPerSecond}} key={c.id} disabled={busy} draggable={!busy && !selection} aria-pressed={picked.includes(c.id)} className={"track-item "+(caret===c.id?"insert-before":"")} onDragOver={e=>{e.preventDefault();setCaret(edge(e)??"end");}} onDrop={e=>drop(e,edge(e))} onDragStart={e=>drag(e,"clip",c.id)} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey)chooseClip(c.id,e.shiftKey);else perform(e.detail?locate(e.clientX):single(c.id));}}><TrackStrip media={a.media} plan={c.plan} left={start*pixelsPerSecond} scroll={scroll} width={width} scale={pixelsPerSecond}/><strong>{basename(a.media.path)}</strong><small>{fmtTime(end-start)}</small></button>;
    })}
    {!clips.length && !caret && <div className="track-hint">拖素材到这里开始剪辑</div>}
    {caret && dragDuration>0 && <div className="track-ghost" style={{left:insertion*pixelsPerSecond,width:dragDuration*pixelsPerSecond}}>{dragged.map((a,i)=>{const shift=dragged.slice(0,i).reduce((sum,item)=>sum+item.media.durationSec,0)*pixelsPerSecond;return <div className="ghost-strip" key={a.id} style={{left:shift}}><TrackStrip media={a.media} left={insertion*pixelsPerSecond+shift} scroll={scroll} width={width} scale={pixelsPerSecond}/></div>;})}<strong>{dragged.length===1?basename(dragged[0].media.path):dragged.length+" 个素材"}</strong><small>{fmtTime(dragDuration)}</small></div>}
    </div></div>
    <button className="btn small" disabled={!canSplit} onClick={()=>selected&&perform(splitClip(selected,offset))}>分割片段</button>
    <button className="btn small" disabled={!selected||!!selection||busy} onClick={()=>selected&&perform(removeClip(selected))}>移除片段</button>
    <button className="btn small" disabled={!clips.length||busy||!end} onClick={()=>perform(renderTrack(true).then(url=>url&&setPreview(url)))}>整轨预览</button></div>
    {!!rows.length && <div className="batch-results" aria-live="polite">
      {rows.map(row=><div key={row.id}><button className="btn small" disabled={busy||!clips.some(c=>c.id===row.id)}
        onClick={()=>perform(single(row.id).then(()=>useStore.getState().setActiveTab(action==="精剪"?"review":"params")))}>{row.label}</button> {row.status} {row.detail}
        {row.status==="失败" && params && <button className="btn small" disabled={running||busy||!clips.some(c=>c.id===row.id)}
          onClick={()=>void runBatch([row.id],action,params,true)}>重试</button>}</div>)}
      {!running && <button className="btn small" onClick={()=>batch.setState({rows:[]})}>关闭结果</button>}
    </div>}
    {preview&&<div className="modal-backdrop"><div className="modal"><video controls autoPlay src={preview} style={{width:"100%"}}/><button className="btn" onClick={()=>{perform(window.roughcut.releaseLayoutPreview(preview));setPreview("");}}>关闭预览</button></div></div>}
  </section>;
}

export function ProjectLibrary({onDragAssets}:{onDragAssets:(ids:string[])=>void}) {
  const assets=project(s=>s.assets).filter(a=>!a.hidden);
  const busy=useStore(s=>!!s.loading);
  const [picked,setPicked]=useState<string[]>([]);
  const anchor=useRef<string|null>(null);
  const selected=assets.filter(a=>picked.includes(a.id)).map(a=>a.id);
  function choose(id:string,extend:boolean,toggle:boolean) {
    const index=assets.findIndex(a=>a.id===id);
    const start=assets.findIndex(a=>a.id===anchor.current);
    if(extend && start>=0) {
      setPicked(assets.slice(Math.min(start,index),Math.max(start,index)+1).map(a=>a.id));
    } else {
      anchor.current=id;
      setPicked(toggle ? selected.includes(id)?selected.filter(v=>v!==id):[...selected,id] : [id]);
    }
  }
  function startDrag(e:DragEvent,id:string) {
    const ids=selected.includes(id)?selected:[id];
    if(!selected.includes(id)) choose(id,false,false);
    onDragAssets(ids);
    e.dataTransfer.effectAllowed="copy";
    e.dataTransfer.setData("roughcut/assets",JSON.stringify(ids));
    if(ids.length>1) {
      const badge=document.createElement("div");
      badge.className="asset-drag-count";
      badge.textContent=ids.length+" 个素材";
      document.body.append(badge);
      e.dataTransfer.setDragImage(badge,12,12);
      requestAnimationFrame(()=>badge.remove());
    }
  }
  return <div className="project-library" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();perform(addAssets(Array.from(e.dataTransfer.files,f=>window.roughcut.getPathForFile(f))));
  }}>
    <strong>素材库</strong>
    <button className="btn small" disabled={busy} onClick={()=>perform(addAssets())}>添加素材</button>
    {!!selected.length && <button className="btn small" disabled={busy} title="保留磁盘文件及已加入轨道的片段" onClick={()=>{removeLibraryAssets(selected);setPicked([]);anchor.current=null;}}>从库中移除（{selected.length}）</button>}
    {selected.length>1 && <button className="btn small" disabled={busy}
      onClick={()=>perform(insertClips(selected))}>加入轨道（{selected.length}）</button>}
    {assets.map(a=><div key={a.id} className="asset-card" data-selected={selected.includes(a.id)}
      draggable={!a.missing&&!busy} onDragEnd={()=>onDragAssets([])} onDragStart={e=>startDrag(e,a.id)}
      onClick={e=>choose(a.id,e.shiftKey,e.metaKey||e.ctrlKey)}>
      <label onClick={e=>e.stopPropagation()}><input type="checkbox" checked={selected.includes(a.id)}
        aria-label={"选择 "+basename(a.media.path)} onChange={()=>choose(a.id,false,true)}/> {basename(a.media.path)}</label>
      {a.media.video&&!a.missing&&<video muted preload="metadata" onLoadedMetadata={e=>{e.currentTarget.currentTime=Math.min(.1,e.currentTarget.duration/2);}} src={"rcmedia://media/"+encodeURIComponent(a.media.path)}/>}
      <span>{fmtTime(a.media.durationSec)}</span>
      {(a.missing || selected.length<=1) && <button className="btn small" disabled={busy} onClick={e=>{
        e.stopPropagation();perform(a.missing?relink(a.id):insertClips([a.id]));
      }}>{a.missing?"重新定位":"加入轨道"}</button>}
    </div>)}
  </div>;
}
