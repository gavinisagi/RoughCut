import {checkedModel} from "./model-health";
import {create} from "zustand";
import {roughStagePreview} from "@roughcut/core/pure";
import {project} from "./project";
import {selectClip} from "./project-actions";
import {batch} from "./batch-edit";
import {useStore,llmConfigOf,flushCutParams} from "./store";
import {roughDraft} from "./rough-draft";

export const spoken=create<{busy:boolean;phase:string;index:number;total:number;count:number;scope:string;times:Record<string,number>;label:string;error:string;controller?:AbortController}>(()=>({busy:false,phase:"",index:0,total:0,count:0,scope:"",times:{},label:"",error:""}));
export async function runSpoken(ids:string[],rough=true){
  if(!ids.length||spoken.getState().busy||batch.getState().running||useStore.getState().asrBusy)return;
  flushCutParams();
  const controller=new AbortController(),signal=controller.signal;
  const state=useStore.getState,initial=project.getState().selected;
  const selection=batch.getState().selection;
  const targets=project.getState().clips.filter(c=>ids.includes(c.id));
  const model=llmConfigOf(state().settings);
  const started=performance.now();
  let active=initial,label="准备";
  const times:Record<string,number>={};
  let phase="",since=started;
  const mark=(next:string)=>{
    const now=performance.now();if(phase)times[phase]=(times[phase]??0)+now-since;
    since=now;phase=next;
  };
  const progress=(value:string)=>{label=value;spoken.setState({label:value,phase});};
  function check(){signal.throwIfAborted();if(project.getState().selected!==active)throw Error("选区已变化，本次任务停止");}
  spoken.setState({busy:true,count:targets.length,scope:JSON.stringify([...ids].sort()),times:{},controller,label,error:""});
  try{
    if(model){
      mark("预检");progress("模型预检");
      for(const config of model==="codex"?[model] as const:["codex" as const,model]){
        const test=await checkedModel(config);check();if(!test.ok)throw Error(test.message);
      }
    }
    for(const [i,target] of targets.entries()){
      mark("");check();spoken.setState({index:i+1});
      if(!project.getState().clips.some(c=>c.id===target.id&&c.plan===target.plan))throw Error("待处理片段已变化");
      if(active!==target.id){await selectClip(target.id,!!selection);active=target.id;check();}
      const prefix=`${i+1}/${targets.length} · `;
      if(!state().plan||state().error)throw Error(state().error||"片段未就绪");
      if(rough&&!state().plan?.confirmedStage){
        mark("粗剪");progress(prefix+"波形粗剪");state().recompute();
        const draft=roughDraft(state().plan);
        if(draft&&roughStagePreview(draft).count && !await state().switchRoughStage())throw Error(state().error||"无法保存粗剪");
        check();
      }
      useStore.setState({asrError:null});
      const stages=[
        ["转录",()=>!!state().plan?.transcript,()=>state().runTranscribe(signal)],
        ["字幕校对",()=>!model||!!state().plan?.transcript?.proofread,()=>state().runProofread(signal)],
        ["语义审查",()=>!model||!!state().plan?.transcript?.reviewedBy,()=>state().runReview(signal)]
      ] as const;
      for(const [name,done,run] of stages){
        if(done())continue;
        mark(name);progress(prefix+name);await run();check();if(state().asrError||!done())throw Error(state().asrError||"阶段未完成");
      }
    }
    progress(`已完成 ${targets.length} 段 · ${Math.max(1,Math.round((performance.now()-started)/1000))} 秒`);
  }catch(e){if(signal.aborted)progress("已取消");else spoken.setState({error:label+" · "+String(e)});}
  finally{
    if(signal.aborted)useStore.setState({asrBusy:null});
    try{
      if(project.getState().selected===active){
        if(initial&&initial!==active&&project.getState().clips.some(c=>c.id===initial))await selectClip(initial,!!selection);
        if(selection)batch.setState({selection:selection.filter(id=>project.getState().clips.some(c=>c.id===id))});
      }
    }finally{mark("");spoken.setState({busy:false,controller:undefined,times,total:performance.now()-started});}
  }
}
