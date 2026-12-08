import {t} from "../interface-language";
import {useEffect,useRef,useState,type PointerEvent} from "react";
import {instanceSourceTime,type CutPlan} from "@roughcut/core/pure";
import {outputTime} from "../stage-time";
import {project} from "../project";
import {perform} from "../project-actions";
import {useStore} from "../store";

export function WaveRange({id,plan,left,width,scale,active,single,choose}:{id:string;plan:CutPlan;left:number;width:number;scale:number;active:boolean;single:(id:string)=>Promise<void>;choose:(id:string,range:boolean)=>void}) {
  const saved=useStore(s=>active?s.selection:null);
  const gesture=useRef<{anchor:number;down:number;edge:boolean}|null>(null);
  const [draft,setDraft]=useState<[number,number]|null>(null);
  const range=draft??(saved?[outputTime(plan.keepSegments,saved.start),outputTime(plan.keepSegments,saved.end)]:null);
  const offset=(e:PointerEvent<HTMLDivElement>)=>Math.min(plan.stats.outputDuration,Math.max(0,(e.clientX-e.currentTarget.getBoundingClientRect().left)/scale));
  const clear=()=>{gesture.current=null;setDraft(null);};
  useEffect(()=>{const cancel=(e:KeyboardEvent)=>{if(e.key==="Escape")clear();};window.addEventListener("keydown",cancel);return ()=>window.removeEventListener("keydown",cancel);},[]);
  return <div className="wave-hit" aria-label={t("拖动波形选择范围")} style={{left,width}} onPointerDown={e=>{
    if(e.button!==0||useStore.getState().loading)return;
    if(e.metaKey||e.ctrlKey||e.shiftKey){choose(id,e.shiftKey);return;}
    const pos=offset(e),edge=(e.target as HTMLElement).dataset.edge;
    gesture.current={down:e.clientX,anchor:range&&edge?range[edge==="start"?1:0]:pos,edge:!!edge};
    e.currentTarget.setPointerCapture(e.pointerId);
  }} onPointerMove={e=>{
    const g=gesture.current;if(!g||(!g.edge&&Math.abs(e.clientX-g.down)<3))return;
    const pos=offset(e);setDraft([Math.min(g.anchor,pos),Math.max(g.anchor,pos)]);
  }} onPointerCancel={clear} onPointerUp={e=>{
    const g=gesture.current;if(!g)return;
    const pos=offset(e),drag=g.edge||Math.abs(e.clientX-g.down)>=3;
    clear();perform((async()=>{
      await single(id);
      if(project.getState().selected!==id||useStore.getState().plan!==plan)return;
      const st=useStore.getState();st.stopPlayback();
      if(drag){
        const a=instanceSourceTime(plan,Math.min(pos,g.anchor)),b=instanceSourceTime(plan,Math.max(pos,g.anchor));
        useStore.setState({manualMode:true,selection:a<b?{start:a,end:b,confirm:false}:null});
      }else {useStore.setState({selection:null});st.seek(instanceSourceTime(plan,pos));}
    })());
  }}>
    {range&&<span className="wave-range" style={{left:range[0]*scale,width:(range[1]-range[0])*scale}}>
      <i data-edge="start"/><i data-edge="end"/></span>}
  </div>;
}
