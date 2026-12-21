import {mergeBoundary} from "./timeline-captions.js";
import {withTranscript} from "./plan.js";
import type {CutPlan} from "./types.js";
import type {proofreadAndReview} from "./proofread.js";

export function reviewedPlan(plan:CutPlan,reply:Awaited<ReturnType<typeof proofreadAndReview>>):CutPlan {
  const tr=plan.transcript!;
  const byId=new Map(reply.verdicts.map(v=>[v.id,v]));
  const segments=tr.segments.map(row=>({...row,...byId.get(row.id),captionFixes:reply.fixes[row.id]??row.captionFixes}));
  const boundaries=reply.boundaries.filter(m=>{
    const i=segments.findIndex(s=>s.id===m.previous),left=segments[i],right=segments[i+1];
    return left&&right?.id===m.next&&plan.keepSegments.some(([a,b])=>a<=left.start&&right.end<=b);
  });
  return {...plan,transcript:{...tr,proofread:true,reviewedBy:"codex",segments,boundaries}};
}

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
