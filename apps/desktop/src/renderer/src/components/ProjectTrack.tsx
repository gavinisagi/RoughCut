import {backgroundTail} from "../background-tail";
import {locate as locateBackground} from "../background";
import {backgroundParts,type SpeedRange,clipDuration,speedParts,toOutput,toSource} from "@roughcut/core/pure";
import {bg,deleteBackground,splitBackground} from "../background";
import {clipEnd} from "@roughcut/core/pure";
import {selectedClips,statusText,t} from "../interface-language";
import {BackgroundLane} from "./BackgroundLane";
import {roughDraft,useDraftRevision} from "../rough-draft";
import {createPortal} from "react-dom";
import {batch,runBatch} from "../batch-edit";
import {useEffect,useRef,useState,type DragEvent} from "react";
import {project} from "../project";
import {addAssets,deleteSelectedClips,insertClips,moveClip,perform,relink,removeLibraryAssets,removeClip,renderTrack,selectClip,splitClip} from "../project-actions";
import {preparingMedia,useStore} from "../store";
import {basename,clockLabel,fmtTime} from "../util";

import {SeamAudition} from "./SeamAudition";
import {trackParts,isJoin,prepareSeams} from "../seams";
import {useMemo,useCallback,Fragment} from "react";
import {TrackStrip} from "./TrackStrip";
import {RangeSpeed} from "./RangeSpeed";
export function ProjectTrack({dragAssets}:{dragAssets:string[]}) {
  const {assets,clips,selected,smoothSeams}=project();
  const parts=useMemo(()=>trackParts({assets,clips}),[assets,clips]);
  const joins=useMemo(()=>parts.map((p,i)=>isJoin(parts[i-1],p)),[parts]);
  const [listen,setListen]=useState<number|null>(null);
  const closeListen=useCallback(()=>setListen(null),[]);
  useEffect(()=>{setListen(null);if(smoothSeams)perform(prepareSeams(project.getState()));},[parts,smoothSeams]);
  const {selection,rows,running,params,action}=batch();
  useDraftRevision();
  const [menu,setMenu]=useState<{id:string;x:number;y:number}|null>(null);
  useEffect(()=>{
    if(!menu)return;
    const dismiss=(e:PointerEvent)=>{if(!(e.target as HTMLElement).closest(".clip-menu"))setMenu(null);};
    const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(null);};
    window.addEventListener("pointerdown",dismiss);window.addEventListener("keydown",esc);
    return ()=>{window.removeEventListener("pointerdown",dismiss);window.removeEventListener("keydown",esc);};
  },[menu]);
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
  const durations=clips.map(c=>c.plan?clipDuration(c):assets.find(a=>a.id===c.asset)!.media.durationSec);
  const mainEnd=durations.reduce((sum,d)=>sum+d,0);
  const backgrounds=project(s=>s.backgrounds);
  const draftBackground=bg(s=>s.draft);
  const tailTime=backgroundTail(s=>s.time);
  const total=Math.max(mainEnd,...backgrounds.filter(b=>!b.disabled).map(clipEnd));
  const [scaleOverride,setScale]=useState<number|null>(null);
  const pixelsPerSecond=scaleOverride??(total>0?Math.max(.05,Math.min(1200,(width-8)/(total+dragDuration))):24);

  const zoomAnchor=useRef<{time:number;x:number}|null>(null);
  useEffect(()=>{
    const el=viewport.current!;
    const wheel=(e:WheelEvent)=>{
      if(!e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      e.preventDefault();
      const x=e.clientX-el.getBoundingClientRect().left-el.clientLeft;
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
  const [draggingClip,setDraggingClip]=useState(false);
  const drag=(e:DragEvent,kind:string,id:string)=>e.dataTransfer.setData("roughcut/"+kind,id);
  useEffect(()=>{
    const clear=()=>{setCaret(null);setDraggingClip(false);};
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
  const caretIndex=clips.findIndex(c=>c.id===caret);
  const insertion=caretIndex<0?mainEnd:durations.slice(0,caretIndex).reduce((sum,d)=>sum+d,0);
  const selectedIndex=clips.findIndex(c=>c.id===selected);
  const currentPlan=clips[selectedIndex]?.plan;
  const loadedId=useStore(s=>s.installedClipId);
  const loadedIndex=clips.findIndex(c=>c.id===loadedId);
  const loaded=clips[loadedIndex];
  const clipParts=speedParts(loaded?.plan?.keepSegments??[],loaded?.speeds);
  const realOffset=toOutput(clipParts,sourceTime);
  const offset=currentPlan?.keepSegments.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(b,sourceTime)-a),0)??0;
  const cursor=tailTime??(durations.slice(0,Math.max(0,loadedIndex)).reduce((sum,d)=>sum+d,0)+realOffset);
  const multiBg=bg(s=>s.group.length>1);
  const backgroundId=bg(s=>s.selected);
  const background=project(s=>s.backgrounds.find(b=>b.id===backgroundId));
  const [pickedMain,setPickedMain]=useState<string|null>(null);
  const mainTarget=clips.some(c=>c.id===pickedMain)?pickedMain:selected;
  const [shiftLeft,setShiftLeft]=useState(false);
  const deletion=useRef<HTMLDialogElement>(null);
  const [targets,setTargets]=useState<{ids:string[];background:boolean}|null>(null);
  useEffect(()=>{if(targets)deletion.current?.showModal();},[targets]);
  function deleteKey(e:React.KeyboardEvent){
    if(multiBg||!["Delete","Backspace"].includes(e.key)||e.repeat||busy||targets||!(e.target instanceof Element)||
      e.target.closest("input,textarea,[contenteditable=true],dialog"))return;
    const ids=backgroundId?[backgroundId]:selection??(mainTarget?[mainTarget]:[]);
    if(!ids.length)return;
    e.preventDefault();setTargets({ids,background:!!backgroundId});
  }
  const [editingSpeed,setEditingSpeed]=useState(false);
  const [speedWindow,setSpeedWindow]=useState<[number,number,number]>();
  function badges(parts:SpeedRange[],position:number,offset:number,length:number,id:string,isBackground:boolean){
    return parts.filter(p=>p.rate!==1).map(p=>{
      const a=Math.max(0,toOutput(parts,p.start)-offset),b=Math.min(length,toOutput(parts,p.end)-offset);
      if(b<=a)return null;
      return <button key={id+"-"+p.start} className="speed-badge" title={t("局部变速")+" · "+p.rate+"×"} style={{left:(position+a)*pixelsPerSecond,width:(b-a)*pixelsPerSecond,top:isBackground?77:132}}
        onClick={()=>{useStore.getState().stopPlayback();batch.setState({selection:null});bg.setState({selected:isBackground?id:null});
          if(!isBackground){setPickedMain(id);perform(single(id));}
          setSpeedWindow([a,b,p.rate]);setEditingSpeed(true);}}>{p.rate}×</button>;
    });
  }
  const speedClip=clips.find(c=>c.id===mainTarget&&assets.find(a=>a.id===c.asset)?.media.video);
  const canSpeed=!multiBg&&(backgroundId?background?.kind==="video":!selection&&!!speedClip?.plan);
  const canSplit=!multiBg&&!busy && (backgroundId ? !!background && cursor>background.start+.001 && cursor<clipEnd(background)-.001 : mainTarget===selected && !selection && !!currentPlan && offset>.001 && offset<currentPlan.stats.outputDuration-.001);
  const crossing=project(s=>s.backgrounds.find(b=>b.kind==="video" && cursor>b.start+.001 && cursor<clipEnd(b)-.001));
  const throughOffset=toOutput(speedParts(loaded?.plan?.keepSegments??[]),sourceTime);
  const canSplitThrough=!busy && !running && !!crossing && !!loaded?.plan && throughOffset>.001 && throughOffset<loaded.plan.stats.outputDuration-.001;
  function splitThrough(){
    if(!canSplitThrough || !crossing)return;
    useStore.getState().stopPlayback();
    batch.setState({selection:null});
    perform(splitClip(loaded.id,throughOffset,{block:crossing,time:cursor}).then(()=>setPickedMain(project.getState().selected)));
  }
  function split(){
    if(background){splitBackground(background,cursor);return;}
    if(selected)perform(splitClip(selected,offset).then(()=>setPickedMain(project.getState().selected)));
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="b" && canSplit && selected && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)){
        e.preventDefault();split();
      }
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[selected,offset,canSplit,background,cursor]);
  async function locate(x:number) {
    if(busy || !clips.length)return;
    const el=viewport.current!;
    let time=Math.max(0,Math.min(total,(x-el.getBoundingClientRect().left-el.clientLeft+el.scrollLeft)/pixelsPerSecond));
    if(time>=mainEnd&&total>mainEnd){await locateBackground(Math.min(time,total-1e-7));return;}
    backgroundTail.setState({time:null,playing:false});
    let i=0;
    while(i<clips.length-1 && time>=durations[i])time-=durations[i++];
    const clip=clips[i];
    if(!clip.plan)return;
    await single(clip.id);
    if(project.getState().selected===clip.id)useStore.getState().seek(toSource(speedParts(clip.plan.keepSegments,clip.speeds),time));
  }
  const [seamChoices,setSeamChoices]=useState<{indices:number[];x:number;y:number}|null>(null);
  const markerGroups:{x:number;indices:number[]}[]=[];
  if(smoothSeams)parts.forEach((part,index)=>{
    const x=part.offset*pixelsPerSecond;
    if(!joins[index]||x<scroll-10||x>scroll+width)return;
    const group=markerGroups.at(-1);
    if(group&&x-group.x<10)group.indices.push(index);else markerGroups.push({x,indices:[index]});
  });
  let end=0;
  return <section onKeyDown={deleteKey} className="project-dock" data-multiselect={!!selection}>
    {targets&&<dialog className="modal delete-selection" ref={deletion} onClose={()=>{setTargets(null);setShiftLeft(false);}}>
      <h3>{t("删除片段")}</h3><p>{targets.background?t("背景轨"):t("主轨道")} · {targets.ids.length}{t(" 个片段")}</p>
      {targets.background && <label><input type="checkbox" checked={shiftLeft} onChange={event=>setShiftLeft(event.target.checked)}/> {t("将后续背景片段向左平移")}</label>}
      <div className="modal-actions"><button autoFocus className="btn" onClick={()=>deletion.current?.close()}>{t("取消")}</button>
      <button className="btn primary" onClick={()=>{
        if(targets.background)deleteBackground(targets.ids[0],shiftLeft);
        else perform(deleteSelectedClips(targets.ids));deletion.current?.close();
      }}>{t("确认删除")}</button></div></dialog>}
    <div className="project-row"><strong title={t("⌘/Ctrl 单击多选，Shift 单击连续选择")}>{backgroundId?t("背景轨"):selectedClips(picked.length,true)}</strong><div ref={viewport} onScroll={e=>setScroll(e.currentTarget.scrollLeft)} className="track-clips" onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setCaret(null);}} onDragOver={e=>{e.preventDefault();if(e.target===e.currentTarget)setCaret("end");}} onDrop={e=>drop(e)} onDragEnd={()=>setCaret(null)}>
    <div className="track-sheet" style={{backgroundSize:(tick*pixelsPerSecond)+"px 100%",width:Math.max(width,total*pixelsPerSecond,draftBackground?clipEnd(draftBackground)*pixelsPerSecond:0,(caret?insertion+dragDuration:0)*pixelsPerSecond)}}
      onDragOver={e=>{if(e.target===e.currentTarget){e.preventDefault();setCaret("end");}}}>
    <div className="track-ruler" style={{backgroundSize:(tick*pixelsPerSecond/5)+"px 5px"}} title={t("点击或拖动定位 · 滚轮缩放")} aria-label={t("每格 ")+tick+t(" 秒")}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);perform(locate(e.clientX));}}
      onPointerMove={e=>{if(e.buttons===1)perform(locate(e.clientX));}} onPointerUp={e=>perform(locate(e.clientX))}>
      {Array.from({length:Math.ceil(width/(tick*pixelsPerSecond))+2},(_,i)=>Number((firstTick+tick*i).toFixed(2))).map(t=><b key={t} style={{left:t*pixelsPerSecond}}>{clockLabel(t)}{tick<1?"."+Math.round((t%1)*10):""}</b>)}
    </div>
    <BackgroundLane onRemove={id=>setTargets({ids:[id],background:true})} scale={pixelsPerSecond} cursor={cursor}/>
    {project.getState().backgrounds.map(b=>badges(backgroundParts(b),b.start,b.offset??0,clipEnd(b)-b.start,b.id,true))}
    {caret && <div className="track-insertion" style={{left:insertion*pixelsPerSecond}}/>}
    {!!clips.length && <div className="track-playhead" style={{left:cursor*pixelsPerSecond}}/>}
    {clips.map((c,i)=>{
      const a=assets.find(a=>a.id===c.asset)!;
      const start=end;end+=c.plan?clipDuration(c):a.media.durationSec;
      const edge=(e:DragEvent)=>e.clientX>e.currentTarget.getBoundingClientRect().left+e.currentTarget.clientWidth/2?clips[i+1]?.id:c.id;
      return <Fragment key={c.id}><button title={basename(a.media.path)+" · "+fmtTime(end-start)} style={{width:(end-start)*pixelsPerSecond,left:start*pixelsPerSecond}} key={c.id} onContextMenu={e=>{e.preventDefault();bg.setState({selected:null});setPickedMain(c.id);perform(single(c.id));setMenu({id:c.id,x:Math.min(e.clientX,innerWidth-190),y:Math.min(e.clientY,innerHeight-126)});}} disabled={busy} draggable={!busy && !selection} aria-pressed={!backgroundId && (selection?picked.includes(c.id):c.id===mainTarget)} className={"track-item "+(caret===c.id?"insert-before":"")} onDragOver={e=>{e.preventDefault();setCaret(edge(e)??"end");}} onDrop={e=>drop(e,edge(e))} onDragStart={e=>{drag(e,"clip",c.id);setDraggingClip(true);}} onClick={e=>{bg.setState({selected:null});setPickedMain(c.id);if(e.metaKey||e.ctrlKey||e.shiftKey)chooseClip(c.id,e.shiftKey);else perform(e.detail?locate(e.clientX):single(c.id));}}><TrackStrip media={a.media} speeds={c.speeds} plan={c.plan} left={start*pixelsPerSecond} scroll={scroll} width={width} scale={pixelsPerSecond}/><strong>{basename(a.media.path)}</strong><small>{fmtTime(end-start)}</small>
        {c.plan&&roughDraft(c.plan)?.cuts.filter(cut=>cut.kind==="pause"&&cut.enabled).map(cut=>{
          const ranges=c.plan!.keepSegments;
          const from=toOutput(speedParts(ranges,c.speeds),cut.remove[0]),to=toOutput(speedParts(ranges,c.speeds),cut.remove[1]);
          return to>from&&<span key={cut.id} className="rough-band" style={{left:from*pixelsPerSecond,width:(to-from)*pixelsPerSecond}}/>;
        })}
        </button>{c.plan&&badges(speedParts(c.plan.keepSegments,c.speeds),start,0,end-start,c.id,false)}</Fragment>;
    })}
    {smoothSeams && parts.map((p,i)=>{
      const x=p.offset*pixelsPerSecond,w=(p.b-p.a)/p.rate*pixelsPerSecond;
      if(w<22||x+w<scroll||x>scroll+width)return null;
      return <span key={i} className="seam-part" style={{left:x,width:w}}
        aria-label={(t("第 ") + (i+1) + t(" 段，原片 ") + (fmtTime(p.a)) + t(" 至 ") + (fmtTime(p.b)))}>{i+1} · {fmtTime(p.a)} – {fmtTime(p.b)}</span>;
    })}
    {markerGroups.map(({x,indices})=><button key={indices[0]} className="seam-pin"
      style={{left:x,width:Math.min(10,total*pixelsPerSecond-x)}} title={t("试听接缝 · ")+fmtTime(parts[indices[0]].offset)}
      aria-label={t("试听接缝 ")+indices.map(i=>fmtTime(parts[i].offset)).join(", ")} onClick={e=>{
        useStore.getState().stopPlayback();
        if(indices.length===1){setListen(indices[0]);return;}
        const r=e.currentTarget.getBoundingClientRect();
        setSeamChoices({indices,x:Math.min(r.left,innerWidth-170),y:Math.min(r.bottom,innerHeight-160)});
      }}/>)}
    {!clips.length && !caret && <div className="track-hint">{t("拖素材到这里开始剪辑")}</div>}
    {caret && dragDuration>0 && <div className="track-ghost" style={{left:insertion*pixelsPerSecond,width:dragDuration*pixelsPerSecond}}>{dragged.map((a,i)=>{const shift=dragged.slice(0,i).reduce((sum,item)=>sum+item.media.durationSec,0)*pixelsPerSecond;return <div className="ghost-strip" key={a.id} style={{left:shift}}><TrackStrip media={a.media} left={insertion*pixelsPerSecond+shift} scroll={scroll} width={width} scale={pixelsPerSecond}/></div>;})}<strong>{dragged.length===1?basename(dragged[0].media.path):dragged.length+t(" 个素材")}</strong><small>{fmtTime(dragDuration)}</small></div>}
    </div></div>
    <button className="btn small" disabled={!canSplit} onClick={split}>{t("分割片段")}</button>
    <button className="btn small" disabled={!canSplitThrough} onClick={splitThrough}>{t("贯穿裁切")}</button>

    <button className="btn small seam-toggle" aria-pressed={!!smoothSeams} disabled={!clips.length||busy}
      onClick={()=>{useStore.getState().stopPlayback();project.setState({smoothSeams:!smoothSeams});}}>{t("平滑接缝")}</button>
    <button className="btn small" disabled={busy||!canSpeed} onClick={()=>{useStore.getState().stopPlayback();setSpeedWindow(undefined);setEditingSpeed(true);}}>{t("局部变速")}</button>
    {editingSpeed&&canSpeed&&createPortal(<RangeSpeed initial={speedWindow} clip={backgroundId?undefined:speedClip} block={background} total={total} close={()=>setEditingSpeed(false)}/>,document.body)}
    {smoothSeams&&<small>{parts.length}{t(" 段 · ")}{joins.filter(Boolean).length}{t(" 处接缝")}</small>}
    {smoothSeams&&listen!==null&&parts[listen]&&<SeamAudition parts={parts} index={listen} close={closeListen}/>}</div>
    {seamChoices&&<div className="asset-menu clip-menu" role="menu" style={{left:seamChoices.x,top:seamChoices.y,maxHeight:145,overflowY:"auto"}}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSeamChoices(null);}} onKeyDown={e=>{if(e.key==="Escape")setSeamChoices(null);}}>
      {seamChoices.indices.map((index,i)=><button autoFocus={!i} key={index} onClick={()=>{setSeamChoices(null);setListen(index);}}>{t("试听接缝 ")}{fmtTime(parts[index]?.offset??0)}</button>)}</div>}
    {menu&&<div role="menu" className="asset-menu clip-menu" style={{left:menu.x,top:menu.y}} onClick={()=>setMenu(null)}>
      <button onClick={()=>setScale(scaleOverride===null?24:null)}>{scaleOverride===null?t("实际比例"):t("适配轨道")}</button>
      <button disabled={busy} onClick={()=>perform(removeClip(menu.id))}>{t("移除片段")}</button>
      <button disabled={busy} onClick={()=>perform(renderTrack(true).then(url=>url&&setPreview(url)))}>{t("整轨预览")}</button>
    </div>}
    {!!rows.length && (document.getElementById("task-results") || window.roughcutInspectorResults?.()) && createPortal(<div className="batch-results" aria-live="polite">
      {rows.map(row=><div key={row.id}><button className="btn small" disabled={busy||!clips.some(c=>c.id===row.id)}
        onClick={()=>perform(single(row.id).then(()=>useStore.getState().setActiveTab(action==="精剪"?"review":"params")))}>{row.label}</button> {t(row.status)} {row.detail && statusText(row.detail)}
        {row.status==="失败" && params && <button className="btn small" disabled={running||busy||!clips.some(c=>c.id===row.id)}
          onClick={()=>void runBatch([row.id],action,params,true)}>{t("重试")}</button>}</div>)}
      {!running && <button className="btn small" onClick={()=>batch.setState({rows:[]})}>{t("关闭结果")}</button>}
    </div>,(document.getElementById("task-results") || window.roughcutInspectorResults?.())!)}
    {preview&&<div className="modal-backdrop"><div className="modal"><video controls autoPlay src={preview} style={{width:"100%"}}/><button className="btn" onClick={()=>{perform(window.roughcut.releaseLayoutPreview(preview));setPreview("");}}>{t("关闭预览")}</button></div></div>}
  </section>;
}

export function ProjectLibrary({onDragAssets}:{onDragAssets:(ids:string[])=>void}) {
  const preparing=preparingMedia(s=>s.paths);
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
      badge.textContent=ids.length+t(" 个素材");
      document.body.append(badge);
      e.dataTransfer.setDragImage(badge,12,12);
      requestAnimationFrame(()=>badge.remove());
    }
  }
  const [menu,setMenu]=useState<{ids:string[];x:number;y:number;owner:HTMLElement}|null>(null);
  const popup=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!menu)return;
    popup.current?.querySelector("button")?.focus();
    const outside=(e:PointerEvent)=>{if(!popup.current?.contains(e.target as Node))setMenu(null);};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();menu.owner.focus();setMenu(null);}};
    document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",key);
    return ()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",key);};
  },[menu]);
  function closeMenu(){menu?.owner.focus();setMenu(null);}
  function openMenu(id:string,x:number,y:number,owner:HTMLElement){
    const ids=selected.includes(id)?selected:[id];
    if(!selected.includes(id))choose(id,false,false);
    setMenu({ids,x:Math.max(0,Math.min(x,innerWidth-190)),y:Math.max(0,Math.min(y,innerHeight-126)),owner});
  }
  return <div className="project-library" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();perform(addAssets(Array.from(e.dataTransfer.files,f=>window.roughcut.getPathForFile(f))));
  }}>
    <header><strong>{t("素材库 ")}<span className="asset-count">({assets.length})</span></strong>
      <button className="btn small" disabled={busy} onClick={()=>perform(addAssets())}>{t("＋ 添加素材")}</button></header>
    {assets.map(a=><button type="button" key={a.id} className="asset-card" title={basename(a.media.path)}
      aria-pressed={selected.includes(a.id)} data-selected={selected.includes(a.id)} aria-haspopup="menu"
      draggable={!a.missing&&!busy} onDragEnd={()=>onDragAssets([])} onDragStart={e=>startDrag(e,a.id)}
      onContextMenu={e=>{e.preventDefault();openMenu(a.id,e.clientX,e.clientY,e.currentTarget);}}
      onKeyDown={e=>{if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();openMenu(a.id,r.left+12,r.bottom,e.currentTarget);}}}
      onClick={e=>choose(a.id,e.shiftKey,e.metaKey||e.ctrlKey)}>
      <span className="asset-thumb">{/\.(png|jpe?g|webp)$/i.test(a.media.path)&&!a.missing?<img alt="" src={"rcmedia://media/"+encodeURIComponent(a.media.path)}/>:a.media.video&&!a.missing?<video muted preload="metadata" onLoadedMetadata={e=>{e.currentTarget.currentTime=Math.min(.1,e.currentTarget.duration/2);}} src={"rcmedia://media/"+encodeURIComponent(a.media.path)}/>:a.missing?t("失联"):t("音频")}<small>{clockLabel(a.media.durationSec)}</small></span>
      <strong>{basename(a.media.path)}</strong><span className="asset-duration">{t("时长：")}{clockLabel(a.media.durationSec,true)}{preparing.has(a.media.path)?t(" · 准备中"):""}</span>
    </button>)}
    {menu&&<div ref={popup} role="menu" onKeyDown={e=>{
        const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement)+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length]?.focus();}
        if(e.key==="Tab")setMenu(null);
      }} className="asset-menu" style={{left:menu.x,top:menu.y}} onClick={closeMenu}>
      <button role="menuitem" disabled={busy} onClick={()=>perform(insertClips(menu.ids))}>{t("加入轨道（")}{menu.ids.length}）</button>
      {menu.ids.length===1&&assets.find(a=>a.id===menu.ids[0])?.missing&&<button role="menuitem" onClick={()=>perform(relink(menu.ids[0]))}>{t("重新定位")}</button>}
      <button role="menuitem" disabled={busy} onClick={()=>{removeLibraryAssets(menu.ids);setPicked([]);anchor.current=null;}}>{t("从素材库移除（")}{menu.ids.length}）</button>
    </div>}
  </div>;
}
