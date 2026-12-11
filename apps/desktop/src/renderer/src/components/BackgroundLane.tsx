import {backgroundParts,toOutput,toSource} from "@roughcut/core/pure";
import {batch} from "../batch-edit";
import {timelineHistory,restoreEdit} from "../timeline-history";
import {t} from "../interface-language";
import {useEffect,useRef,useState} from "react";
import {clipEnd} from "@roughcut/core/pure";
import {bg,blocks,toggleRecordingLinks,editPresenter,insertBackground,commitBlock,locate,trackEnd,type Block} from "../background";
import {project} from "../project";
import {perform} from "../project-actions";
import {useStore} from "../store";
import {basename} from "../util";

export function BackgroundLane({scale,cursor,onRemove}:{scale:number;cursor:number;onRemove:(id:string)=>void}){
  const {undo,redo}=timelineHistory();
  const {pending,selected,draft,group}=bg(),{clips,assets}=project();
  const lane=useRef<HTMLDivElement>(null);
  const drag=useRef<{block:Block;x:number;mode:string}|null>(null);
  const items=blocks();
  const videos=JSON.stringify([...new Set(items.concat(pending?[pending.block]:[]).filter(b=>b.kind==="video").map(b=>b.path))].sort());
  const [posters,setPosters]=useState<Record<string,{urls:string[];interval:number}>>({});
  useEffect(()=>{
    let active=true;
    const urls:string[]=[];
    setPosters({});
    for(const path of JSON.parse(videos) as string[]){
      void window.roughcut.trackOverview(path,"coarse").then(result=>{
        if(!active)return;
        const frames=result.frames.map(bytes=>URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"image/jpeg"})));
        urls.push(...frames);
        setPosters(previous=>({...previous,[path]:{urls:frames,interval:result.interval}}));
      }).catch(()=>{});
    }
    return ()=>{active=false;urls.forEach(url=>URL.revokeObjectURL(url));};
  },[videos]);
  const time=(x:number)=>Math.max(0,(x-lane.current!.getBoundingClientRect().left)/scale);
  const anchor=useRef<string|null>(null);
  const active=items.find(b=>b.id===selected);
  const recordings=items.filter(b=>b.kind==="video"&&(group.length?group.includes(b.id):b.id===selected));
  const synced=recordings.length>0&&recordings.every(b=>b.recordingId);
  return <div ref={lane} className="background-lane" aria-label={t("背景轨")}
    onDragOver={e=>{e.preventDefault();e.stopPropagation();}} onDrop={e=>{
      e.preventDefault();e.stopPropagation();const t=time(e.clientX);
      const file=e.dataTransfer.files[0],ids=e.dataTransfer.getData("roughcut/assets");
      if(file)perform(window.roughcut.probeAsset(window.roughcut.getPathForFile(file)).then(m=>insertBackground(t,m)));
      else if(ids){const a=assets.find(a=>a.id===JSON.parse(ids)[0]);if(a)perform(insertBackground(t,a.media));}
    }}>
    <div className="bg-controls"><button disabled={!!pending||!clips.length} onClick={()=>perform(insertBackground(cursor))}>{t("＋ 背景")}</button>
    {group.length>1&&active&&<button onClick={()=>perform((async()=>{
      useStore.getState().stopPlayback();
      if(cursor<active.start||cursor>=clipEnd(active))await locate(active.start);
      if(!useStore.getState().plan?.input.video)throw Error(t("此处主轨没有可圈选的人物画面"));
      bg.setState({placing:true});
    })())}>{t("批量编排主轨画面")} ({group.length})</button>}
    {!!recordings.length&&!pending&&<button aria-pressed={synced} onClick={()=>toggleRecordingLinks(recordings.map(b=>b.id))}>{t(synced?"解除同步剪切":"同步剪切")}</button>}
    {group.length<2&&active&&!active.disabled&&!pending&&<button onClick={()=>perform(editPresenter(active,cursor))}>{t("编辑主轨画面")}</button>}
    {group.length<2&&active&&<button onClick={()=>onRemove(active.id)}>{t("移除背景")}</button>}
    {undo.length>0&&<button onClick={()=>perform(restoreEdit(false))}>{t("撤销")}</button>}{redo.length>0&&<button onClick={()=>perform(restoreEdit(true))}>{t("重做")}</button>}
    {active&&!pending&&<small className="bg-selection-hint">{t("⌘/Ctrl 点选，Shift 连选背景片段")}</small>}</div>
    {[...items,...(pending&&!pending.original?[pending.block]:[])].map(item=>{
      const b=draft?.id===item.id?draft:item;
      const poster=posters[b.path];
      const time=b.from+toSource(backgroundParts(b),b.offset??0);
      const thumbnail=poster?.urls[Math.min(poster.urls.length-1,Math.floor(time/poster.interval))];
      const parts=backgroundParts(b);
      const seams=(b.cuts??[]).map(([a])=>toOutput(parts,a)-(b.offset??0))
        .filter(time=>time>0&&time<clipEnd(b)-b.start);
      return <button key={item.id+"-"+item.start} className="bg-block" aria-pressed={selected===b.id||group.includes(b.id)} disabled={!!pending}
        style={{left:b.start*scale,width:(clipEnd(b)-b.start)*scale}} title={basename(b.path)+" · "+t("⌘/Ctrl 点选，Shift 连选背景片段")}
        onPointerDown={e=>{
          if(e.shiftKey||e.ctrlKey||e.metaKey){
            e.preventDefault();useStore.getState().stopPlayback();batch.setState({selection:null});
            const ids=group.length?group:selected?[selected]:[];
            const pivot=items.findIndex(b=>b.id===(anchor.current??selected)),index=items.indexOf(item);
            const next=e.shiftKey&&pivot>=0?items.slice(Math.min(pivot,index),Math.max(pivot,index)+1).map(b=>b.id):
              ids.includes(item.id)?ids.filter(id=>id!==item.id):[...ids,item.id];
            if(!e.shiftKey)anchor.current=item.id;
            const primary=selected&&next.includes(selected)?selected:next[0]??null;
            bg.setState({selected:primary,group:next.length>1?next:[],draft:null});return;
          }
          anchor.current=item.id;bg.setState({group:[],placing:false});
          e.currentTarget.setPointerCapture(e.pointerId);useStore.getState().stopPlayback();
          drag.current={block:item,x:e.clientX,mode:(e.target as HTMLElement).dataset.edge??"move"};
          batch.setState({selection:null});bg.setState({selected:item.id});if(cursor<item.start||cursor>=clipEnd(item))perform(locate(item.start));}}
        onPointerMove={e=>{const d=drag.current;if(!d||d.block!==item&&d.block.id!==item.id)return;
          const delta=(e.clientX-d.x)/scale;if(Math.abs(delta*scale)<2)return;
          const v=d.block,end=clipEnd(v),length=end-v.start,offset=v.offset??0;
          const min=Math.max(0,...items.filter(x=>clipEnd(x)<=v.start+.000001).map(clipEnd));
          const max=Math.min(v.kind==="image"?trackEnd():Infinity,...items.filter(x=>x.start>=end-.000001).map(x=>x.start));
          const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
          const snap=(n:number)=>[cursor,min,max].find(t=>Math.abs(t-n)*scale<5)??n;
          let next:Block;
          if(d.mode==="left"){const start=clamp(snap(v.start+delta),Math.max(min,v.kind==="video"?v.start-offset:0),end-.03);
            next={...v,start,offset:v.kind==="video"?offset+start-v.start:0,visibleDuration:end-start};}
          else if(d.mode==="right"){const stop=clamp(snap(end+delta),v.start+.03,Math.min(max,v.kind==="video"?v.start+toOutput(backgroundParts(v))-offset:max));
            next={...v,visibleDuration:stop-v.start};}
          else next={...v,start:clamp(snap(v.start+delta),min,max-length)};
          bg.setState({draft:next});}}
        onPointerCancel={()=>{drag.current=null;bg.setState({draft:null});}}
        onPointerUp={()=>{const v=bg.getState().draft;if(v&&drag.current)commitBlock(drag.current.block,v);drag.current=null;}}>
        <i data-edge="left"/>{seams.map(time=><span key={time} aria-hidden="true" className="bg-auto-seam" style={{left:time*scale}}/>)}{b.kind==="image"?<img alt="" src={"rcmedia://media/"+encodeURIComponent(b.path)}/>:thumbnail?<img alt="" src={thumbnail}/>:null} {pending?.block===item?t("待圈选 · "):""}{b.recordingId?"↔ ":""}{basename(b.path)}<i data-edge="right"/></button>;
    })}
  </div>;
}
