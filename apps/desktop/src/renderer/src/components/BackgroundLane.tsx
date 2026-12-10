import {PresenterPosition} from "./PresenterPosition";
import {backgroundParts,toOutput} from "@roughcut/core/pure";
import {batch} from "../batch-edit";
import {timelineHistory,restoreEdit} from "../timeline-history";
import {t} from "../interface-language";
import {useRef} from "react";
import {clipEnd} from "@roughcut/core/pure";
import {bg,blocks,insertBackground,commitBlock,locate,trackEnd,type Block} from "../background";
import {project} from "../project";
import {perform} from "../project-actions";
import {useStore} from "../store";
import {basename} from "../util";

export function BackgroundLane({scale,cursor}:{scale:number;cursor:number}){
  const {undo,redo}=timelineHistory();
  const {pending,selected,draft}=bg(),{clips,assets}=project();
  const lane=useRef<HTMLDivElement>(null);
  const drag=useRef<{block:Block;x:number;mode:string}|null>(null);
  const items=blocks();
  const time=(x:number)=>Math.max(0,(x-lane.current!.getBoundingClientRect().left)/scale);
  const active=items.find(b=>b.id===selected);
  return <div ref={lane} className="background-lane" aria-label={t("背景轨")}
    onDragOver={e=>{e.preventDefault();e.stopPropagation();}} onDrop={e=>{
      e.preventDefault();e.stopPropagation();const t=time(e.clientX);
      const file=e.dataTransfer.files[0],ids=e.dataTransfer.getData("roughcut/assets");
      if(file)perform(window.roughcut.probeAsset(window.roughcut.getPathForFile(file)).then(m=>insertBackground(t,m)));
      else if(ids){const a=assets.find(a=>a.id===JSON.parse(ids)[0]);if(a)perform(insertBackground(t,a.media));}
    }}>
    <div className="bg-controls"><button disabled={!!pending||!clips.length} onClick={()=>perform(insertBackground(cursor))}>{t("＋ 背景")}</button>
    {active&&!active.disabled&&!pending&&<PresenterPosition key={active.id} block={active} cursor={cursor}/>}
    {active&&<button onClick={()=>commitBlock(active,null)}>{t("移除背景")}</button>}
    {undo.length>0&&<button onClick={()=>perform(restoreEdit(false))}>{t("撤销")}</button>}{redo.length>0&&<button onClick={()=>perform(restoreEdit(true))}>{t("重做")}</button>}</div>
    {[...items,...(pending?[pending.block]:[])].map(item=>{
      const b=draft?.id===item.id?draft:item;
      return <button key={item.id+"-"+item.start} className="bg-block" aria-pressed={selected===b.id} disabled={!!pending}
        style={{left:b.start*scale,width:Math.max(3,(clipEnd(b)-b.start)*scale)}} title={basename(b.path)}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);useStore.getState().stopPlayback();
          drag.current={block:item,x:e.clientX,mode:(e.target as HTMLElement).dataset.edge??"move"};
          batch.setState({selection:null});bg.setState({selected:item.id});if(cursor<item.start||cursor>=clipEnd(item))perform(locate(item.start));}}
        onPointerMove={e=>{const d=drag.current;if(!d||d.block!==item&&d.block.id!==item.id)return;
          const delta=(e.clientX-d.x)/scale;if(Math.abs(delta*scale)<2)return;
          const v=d.block,end=clipEnd(v),length=end-v.start,offset=v.offset??0;
          const min=Math.max(0,...items.filter(x=>clipEnd(x)<=v.start+.000001).map(clipEnd));
          const max=Math.min(trackEnd(),...items.filter(x=>x.start>=end-.000001).map(x=>x.start));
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
        <i data-edge="left"/>{b.kind==="image"?<img alt="" src={"rcmedia://media/"+encodeURIComponent(b.path)}/>:<video muted playsInline preload="metadata" onLoadedMetadata={e=>{e.currentTarget.currentTime=b.from+(b.offset??0)+.001;}} src={"rcmedia://media/"+encodeURIComponent(b.path)}/>} {pending?.block===item?t("待圈选 · "):""}{basename(b.path)}<i data-edge="right"/></button>;
    })}
  </div>;
}
