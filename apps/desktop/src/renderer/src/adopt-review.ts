import {adoptionPlan,reviewedPlan,emptyChanges} from "@roughcut/core/pure";
import {organizeTimeline} from "./caption-organize";
import {project,updateClip} from "./project";
import {useStore,llmConfigOf} from "./store";
import {recordEdit,timelineHistory} from "./timeline-history";

export async function analyzeBoth(signal:AbortSignal){
  const {plan,session,settings}=useStore.getState();
  const clip=project.getState().selected;
  if(!plan?.transcript||!session||!clip)throw Error("片段未就绪");
  const id=crypto.randomUUID();
  const stop=()=>window.roughcut.cancelCombined(id);
  signal.throwIfAborted();
  signal.addEventListener("abort",stop,{once:true});
  try{
    const reply=await window.roughcut.reviewCombined(id,plan,{
      binary:settings.whisperCli||undefined,model:settings.whisperModel||undefined,language:settings.language||"auto"});
    signal.throwIfAborted();
    if(useStore.getState().plan!==plan||useStore.getState().session!==session||project.getState().selected!==clip)
      throw Error("工程已变化，请重新检查");
    useStore.setState({plan:reviewedPlan(plan,reply)});
  }finally{signal.removeEventListener("abort",stop);}
}

// Project subtitles only after all cuts are known. Publish one reversible edit.
export async function adoptReviewed(signal:AbortSignal){
  const before=project.getState(),id=before.selected;
  const clip=before.clips.find(c=>c.id===id);
  const plan=clip?.plan;
  if(!clip||!id||!plan?.transcript?.reviewedBy||useStore.getState().plan!==plan)throw Error("片段未就绪");
  const protectedIds=new Set(before.captionChanges?.removed.filter(r=>r.clip===(clip.captionOrigin??id)).map(r=>r.id));
  const {after,fixes,cuts,skipped}=adoptionPlan(plan,protectedIds);
  const clips=before.clips.map(c=>c===clip?{...c,plan:after}:c);
  const config=llmConfigOf(useStore.getState().settings);
  const organized=await organizeTimeline(clips,before.captionChanges,config,signal,[id]);
  signal.throwIfAborted();
  const current=project.getState();
  if(current.selected!==id||current.clips!==before.clips||current.captionChanges!==before.captionChanges||
     useStore.getState().plan!==plan)throw Error("工程已变化，请重新检查");
  const changes=organized.after===emptyChanges?undefined:organized.after;
  const apply=(redo:boolean)=>{
    const target=redo?after:plan;
    if(project.getState().selected===id)useStore.setState({plan:target});
    else updateClip(id,{plan:target});
    project.setState({captionChanges:redo?changes:before.captionChanges});
  };
  const valid=(redo:boolean)=>project.getState().clips.find(c=>c.id===id)?.plan===(redo?plan:after)&&
    project.getState().captionChanges===(redo?before.captionChanges:changes);
  const changed=after!==plan||before.captionChanges!==changes;
  if(changed){
    apply(true);
    recordEdit({apply,valid});
  }
  return {fixes,cuts,skipped,plan:after,summary:organized.summary,edit:changed?timelineHistory.getState().undo.at(-1):undefined};
}
