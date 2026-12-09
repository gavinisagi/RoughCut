import {useState} from "react";
import {backgroundParts,clipEnd,setSpeed,speedParts,speeds,toOutput,toSource} from "@roughcut/core/pure";
import {commitBlock,type Block} from "../background";
import {project,updateClip,type Clip} from "../project";
import {recordEdit} from "../timeline-history";
import {t} from "../interface-language";

export function RangeSpeed({clip,block,total,close,initial}:{initial?:[number,number,number];clip?:Clip;block?:Block;total:number;close:()=>void}){
  const parts=block?backgroundParts(block):speedParts(clip!.plan!.keepSegments,clip!.speeds);
  const offset=block?.offset??0;
  const length=block?clipEnd(block)-block.start:toOutput(parts);
  const [start,from]=useState(initial?.[0]??0),[end,to]=useState(initial?.[1]??length),[rate,choose]=useState(initial?.[2]??2);
  const valid=Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end<=length+.000001&&end>start;
  const sourceStart=toSource(parts,offset+start),sourceEnd=toSource(parts,offset+end);
  const old=block?.speeds??clip?.speeds;
  let next=old??[];
  if(valid)for(const p of parts){
    const a=Math.max(p.start,sourceStart),b=Math.min(p.end,sourceEnd);
    if(b>a)next=setSpeed(next,a,b,rate);
  }
  const updated=block?backgroundParts({...block,speeds:next}):speedParts(clip!.plan!.keepSegments,next);
  const newOffset=toOutput(updated,toSource(parts,offset));
  const duration=toOutput(updated,toSource(parts,offset+length))-newOffset;
  const limit=block?Math.min(total,...project.getState().backgrounds.filter(b=>b.start>block.start).map(b=>b.start)):Infinity;
  const conflict=!!block&&duration>length+.000001&&block.start+duration>limit+.000001;
  function apply(){
    if(!valid||conflict)return;
    if(block)commitBlock(block,{...block,speeds:next,offset:newOffset,visibleDuration:duration});
    else if(clip){
      const id=clip.id;
      updateClip(id,{speeds:next});
      recordEdit({valid:redo=>project.getState().clips.find(c=>c.id===id)?.speeds===(redo?old:next),
        apply:redo=>updateClip(id,{speeds:redo?next:old})});
    }
    close();
  }
  return <div className="modal-backdrop" onKeyDown={e=>{if(e.key==="Escape")close();}}><section className="modal" role="dialog" aria-label={t("局部变速")}>
    <h3>{t("局部变速")} · {t(block?"背景轨":"主轨道")}</h3>
    {parts.filter(p=>p.rate!==1).map(p=>{const a=Math.max(0,toOutput(parts,p.start)-offset),b=Math.min(length,toOutput(parts,p.end)-offset);
      return b>a&&<button className="btn small" key={p.start} onClick={()=>{from(a);to(b);choose(p.rate);}}>{a.toFixed(2)}–{b.toFixed(2)} s · {p.rate}×</button>;})}
    {([{label:"区间开始",value:start,set:from},{label:"区间结束",value:end,set:to}]).map(({label,value,set})=><label key={label} style={{display:"flex",alignItems:"center",gap:10,margin:"12px 0"}}>{t(label)}
      <input type="range" min={0} max={length} step="any" value={Number.isFinite(value)?value:0} onChange={e=>set(e.target.valueAsNumber)}/>
      <input aria-label={t(label)} style={{width:85}} type="number" step="any" min={0} max={length} value={Number.isFinite(value)?value:""} onChange={e=>set(e.target.valueAsNumber)}/> s</label>)}
    <div>{speeds.map(v=><button autoFocus={v===2} aria-pressed={rate===v} className={"btn small "+(rate===v?"primary":"")} key={v} onClick={()=>choose(v)}>{v}×</button>)}</div>
    <p>{t("片段时长")} {length.toFixed(2)} s → {valid?duration.toFixed(2):"—"} s</p>
    {conflict&&<p role="alert">{t("慢放超出背景轨可用空间")}</p>}
    <button className="btn" onClick={close}>{t("取消")}</button> <button className="btn primary" disabled={!valid||conflict} onClick={apply}>{t("应用")}</button>
  </section></div>;
}
