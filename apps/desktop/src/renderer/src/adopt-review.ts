import {mergeBoundary,withTranscript,type CutPlan} from "@roughcut/core/pure";
import {organizeTimeline} from "./caption-organize";
import {emptyChanges} from "./project-captions";
import {project,updateClip} from "./project";
import {useStore,llmConfigOf} from "./store";
import {recordEdit,timelineHistory} from "./timeline-history";

// Only the explicit opt-in includes the suggestions normally held for audition.
export function adoptionPlan(plan:CutPlan,protectedIds=new Set<number>()){
  const tr=plan.transcript!;
  let fixes=0,cuts=0,skipped=0;
  const [start,end]=plan.sourceRange??[0,plan.stats.originalDuration];
  const locked=new Set([...protectedIds,...Object.keys(tr.cueEdits??{}).map(k=>Number(k.split("/")[0]))]);
  const editable=new Set<number>();
  const segments=tr.segments.map(row=>{
    if(row.dropped||row.start>=end||row.end<=start)return row;
    const candidate=row.verdict==="drop"||row.verdict==="review";
    if(locked.has(row.id)||row.captionParts||row.timingUnavailable||row.end<=row.start||
       row.start<start||row.end>end||!plan.keepSegments.some(([a,b])=>a<row.end&&b>row.start)){
      if(candidate)skipped++;
      return row;
    }
    editable.add(row.id);
    const captionFixes=row.captionFixes?.map(f=>{
      if(f.accepted||f.skippedByUser)return f;
      fixes++;return {...f,accepted:true};
    });
    const drop=candidate&&!row.restoredByUser&&!row.alignment&&
      !plan.cuts.some(c=>!c.enabled&&c.pause[0]<row.end&&c.pause[1]>row.start);
    if(drop)cuts++;
    else if(candidate)skipped++;
    return {...row,captionFixes,dropped:drop};
  });
  const boundaries=tr.boundaries?.map(m=>{
    if(m.accepted||!editable.has(m.previous)||!editable.has(m.next))return m;
    const i=segments.findIndex(s=>s.id===m.next),row=segments[i],left=segments[i-1];
    if(!row||left?.id!==m.previous||row.dropped||left.dropped)return m;
    const at=mergeBoundary(row,m.prefix);
    if(at===undefined||at<=row.start||at>row.end||
       !plan.keepSegments.some(([a,b])=>left.end>a&&row.start>=a&&at<=b)){skipped++;return m;}
    fixes++;return {...m,accepted:true,at};
  });
  const transcript={...tr,segments,boundaries};
  const after=cuts?withTranscript(plan,transcript):fixes?{...plan,transcript}:plan;
  if(cuts&&(!after.keepSegments.length||!segments.some(s=>!s.dropped&&!s.timingUnavailable&&s.text?.trim()&&
      after.keepSegments.some(([a,b])=>s.start<b&&s.end>a))))throw Error("无法剪除整个片段，请逐项审查");
  return {after,fixes,cuts,skipped};
}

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
    const tr=plan.transcript;
    const byId=new Map(reply.verdicts.map(v=>[v.id,v]));
    const segments=tr.segments.map(row=>({...row,...byId.get(row.id),captionFixes:reply.fixes[row.id]??row.captionFixes}));
    const boundaries=reply.boundaries.filter(m=>{
      const i=segments.findIndex(s=>s.id===m.previous),left=segments[i],right=segments[i+1];
      return left&&right?.id===m.next&&plan.keepSegments.some(([a,b])=>a<=left.start&&right.end<=b);
    });
    useStore.setState({plan:{...plan,transcript:{...tr,proofread:true,reviewedBy:"codex",segments,boundaries}}});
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
