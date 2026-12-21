import {proofreadClips} from "./proofread-clips";
import {emptyChanges} from "./project-captions";
import {organizeTimeline,type CaptionSummary} from "./caption-organize";
import {chapterJob,runChapters} from "./chapter-job";
import {speechSpans,distributeRows} from "./timeline-transcript";
import type {CutPlan} from "@roughcut/core/pure";
import {checkedModel} from "./model-health";
import {create} from "zustand";
import {reviewTogether,result,signature} from "./unified-review";
import {mergeBoundary,roughStagePreview} from "@roughcut/core/pure";
import {project} from "./project";
import {autoSpokenCuts} from "./auto-spoken-cuts";
import {recordEdit,timelineHistory} from "./timeline-history";
import {clearEditor,selectClip} from "./project-actions";
import {batch} from "./batch-edit";
import {useStore,llmConfigOf,suggestRough,flushCutParams} from "./store";
import {roughDraft} from "./rough-draft";

export const spoken=create<{adoption?:ReturnType<typeof timelineHistory.getState>["undo"][number];roughNotes:string[];captions?:CaptionSummary;applied?:number;busy:boolean;phase:string;index:number;total:number;count:number;scope:string;times:Record<string,number>;label:string;error:string;controller?:AbortController}>(()=>({roughNotes:[],busy:false,phase:"",index:0,total:0,count:0,scope:"",times:{},label:"",error:""}));
export async function runSpoken(ids:string[],rough=true,adoptAll=false){
  if(!ids.length||chapterJob.getState().phase==="running"||spoken.getState().busy||batch.getState().running||useStore.getState().asrBusy)return;
  flushCutParams();
  const controller=new AbortController(),signal=controller.signal;
  const state=useStore.getState,initial=project.getState().selected;
  const selection=batch.getState().selection;
  const targets=project.getState().clips.filter(c=>ids.includes(c.id));
  const model=llmConfigOf(state().settings);
  const report=result.getState().report;
  const cached=adoptAll&&report?.completed===signature(project.getState())&&!report.undone&&
    ids.length===report.ids.length&&ids.every(id=>report.ids.includes(id))?report:undefined;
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
  spoken.setState({adoption:undefined,roughNotes:[],captions:undefined,applied:undefined,busy:true,count:targets.length,scope:JSON.stringify([...ids].sort()),times:{},controller,label,error:""});
  try{
    if(model){
      mark("预检");progress("模型预检");
      for(const config of model==="codex"?[model] as const:["codex" as const,model]){
        const test=await checkedModel(config);check();if(!test.ok)throw Error(test.message);
      }
    }
    if(rough)for(const [i,target] of targets.entries()){
      mark("");check();spoken.setState({index:i+1});
      if(!project.getState().clips.some(c=>c.id===target.id&&c.plan===target.plan))throw Error("待处理片段已变化");
      if(active!==target.id){await selectClip(target.id,!!selection);active=target.id;check();}
      const prefix=`${i+1}/${targets.length} · `;
      if(!state().plan||state().error)throw Error(state().error||"片段未就绪");
      const current=state().plan!;
      if(!current.confirmedStage&&!current.sourceRange&&!current.transcript&&!current.cuts.length){
        mark("粗剪");progress(prefix+"波形粗剪");
        const result=await suggestRough(signal);
        check();
        if(result!=="ready"){
          const note=result==="partial"?"已保留不确定的停顿":result==="conflict"?"粗剪参数冲突":result==="unavailable"?"语音检测不可用":"无法区分人声与底噪";
          spoken.setState(s=>({roughNotes:[...s.roughNotes,note]}));
          if(result!=="partial")continue;
        }
        const draft=roughDraft(state().plan);
        if(draft&&roughStagePreview(draft).count && !await state().switchRoughStage(undefined,true))throw Error(state().error||"无法保存粗剪");
        check();
      }
    }
    const selectedTargets=cached?[]:project.getState().clips.filter(c=>ids.includes(c.id));
    const analysisPlans=new Map<string,CutPlan>();
    let fresh:ReturnType<typeof distributeRows>|undefined,engine="";
    if(rough){
      mark("转录");progress("连续主轨转录");
      const baseline=signature(project.getState());
      const spans=speechSpans(selectedTargets);
      const {settings}=state();
      const asr=await window.roughcut.transcribe({
        timeline:spans.map(({path,start,end,rate,silent})=>({path,start,end,rate,silent})),
        duration:spans.at(-1)?.to??0,language:settings.language||"auto",
        whisperCli:settings.whisperCli||undefined,whisperModel:settings.whisperModel||undefined
      });
      check();
      if(signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
      fresh=distributeRows(spans,asr.segments);
      engine=asr.engine;
    }
    // Collect missing transcripts first so the multi-selection needs only one proof request.
    const pending=new Map<string,NonNullable<CutPlan["transcript"]>["segments"]>();
    if(adoptAll&&model)for(const target of selectedTargets){
      check();
      if(active!==target.id){await selectClip(target.id,!!selection);active=target.id;check();}
      if(!state().plan?.transcript){
        mark("转录");progress("转录");
        await state().runTranscribe(signal);check();
        if(state().asrError||!state().plan?.transcript)throw Error(state().asrError||"阶段未完成");
      }
      const plan=state().plan!,tr=plan.transcript!;
      if(!tr.proofread)pending.set(target.id,tr.segments.filter(row=>!row.dropped&&
        plan.keepSegments.some(([a,b])=>row.start<b&&row.end>a)));
    }
    let proofs:Awaited<ReturnType<typeof proofreadClips>>|undefined;
    const groups=fresh&&fresh.size>1?fresh:pending;
    if(groups.size&&model){
      mark("字幕校对");progress("字幕校对");
      const baseline=signature(project.getState());
      proofs=await proofreadClips(groups,rows=>window.roughcut.proofread(state().session!.media.path,rows));
      check();
      if(signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
    }
    for(const [i,target] of selectedTargets.entries()){
      check();
      spoken.setState({index:i+1});
      if(active!==target.id){await selectClip(target.id,!!selection);active=target.id;check();}
      const prefix=`${i+1}/${targets.length} · `;
      const base=state().plan;
      if(!base)throw Error("片段未就绪");
      let analysis=base;
      if(fresh){
        const segments=fresh.get(target.id)??[];
        analysis={...base,transcript:{segments,engine,timingSource:"whisper",reviewedBy:null}};
        if(model&&segments.length){
          mark("字幕校对");progress(prefix+"字幕校对");
          const response=proofs?.get(target.id)??await window.roughcut.proofread(state().session!.media.path,segments);
          check();
          analysis={...analysis,transcript:{...analysis.transcript!,proofread:true,boundaries:response.boundaries,
            segments:segments.map(row=>({...row,captionFixes:response.fixes[row.id]??[]}))}};
        }
      }
      useStore.setState({asrError:null});
      const stages=[
        ["转录",()=>!!state().plan?.transcript,()=>state().runTranscribe(signal)],
        ["字幕校对",()=>!model||!!state().plan?.transcript?.proofread,()=>state().runProofread(signal)]
      ] as const;
      if(!fresh&&!adoptAll)for(const [name,done,run] of stages){
        if(done())continue;
        mark(name);progress(prefix+name);await run();check();if(state().asrError||!done())throw Error(state().asrError||"阶段未完成");
      }
      const proof=proofs?.get(target.id);
      if(!fresh&&proof&&base.transcript){
        analysis={...base,transcript:{...base.transcript,proofread:true,boundaries:proof.boundaries,
          segments:base.transcript.segments.map(row=>({...row,captionFixes:proof.fixes[row.id]??row.captionFixes}))}};
      }
      const plan=fresh||adoptAll?analysis:state().plan!,tr=plan.transcript;
      if(tr&&model){
        const segments=tr.segments.map(s=>({...s,captionFixes:s.captionFixes?.map(f=>f.skippedByUser?f:{...f,accepted:true})}));
        const boundaries=tr.boundaries?.map(m=>{
          const i=segments.findIndex(s=>s.id===m.next),row=segments[i],left=segments[i-1];
          if(Object.keys(tr.cueEdits??{}).some(key=>[m.previous,m.next].includes(Number(key.split("/")[0]))))return m;
          if(m.accepted||!row||!left||left.id!==m.previous||row.dropped||left.dropped)return m;
          const at=mergeBoundary(row,m.prefix);
          return at!==undefined&&at>row.start&&at<=row.end&&plan.keepSegments.some(([a,b])=>left.end>a&&row.start>=a&&at<=b)?{...m,accepted:true,at}:m;
        });
        analysis={...plan,transcript:{...tr,segments,boundaries}};
        if(!fresh){
          if(adoptAll)analysisPlans.set(target.id,analysis);
          else useStore.setState({plan:analysis});
        }
      }
      if(fresh){
        analysisPlans.set(target.id,analysis);
        if(!base.transcript)useStore.setState({plan:analysis});
      }
    }
    async function regroup(next:ReturnType<typeof project.getState>){
      if(!rough&&!adoptAll)return next;
      check();
      mark("字幕重组");progress("字幕重组");
      const baseline=signature(project.getState());
      const {after,summary}=await organizeTimeline(next.clips,next.captionChanges,model,signal,ids);
      check();
      if(signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
      spoken.setState({captions:summary});
      return after===(next.captionChanges??emptyChanges)?next:{...next,captionChanges:after};
    }
    if(model){
      mark("语义审查");progress("语义审查");
      if(!cached)result.setState({rows:[],baseline:"",report:undefined});
      const reviewed=cached?{rows:cached.rows,baseline:cached.completed}:await reviewTogether(ids,check,progress,analysisPlans);
      check();
      const before=project.getState();
      if(signature(before)!==reviewed.baseline)throw Error("工程已变化，请重新检查");
      const corrected=cached?.source??(adoptAll?{...before,clips:before.clips.map(c=>
        analysisPlans.has(c.id)?{...c,plan:analysisPlans.get(c.id)}:c)}:before);
      const candidates=reviewed.rows.filter(r=>adoptAll?!r.cut.listenOnly:r.safe).map(r=>r.cut);
      const alreadyApplied=cached&&candidates.every(c=>cached.accepted.includes(c));
      const {next:cut,count,accepted}=alreadyApplied
        ?{next:before,count:cached.accepted.length,accepted:cached.accepted}
        :autoSpokenCuts(corrected,candidates);
      // A new cut invalidates the caption fingerprint. Preserve layouts outside this selection.
      const staged=cached&&!alreadyApplied?{...cut,captionChanges:{...(cut.captionChanges??emptyChanges),
        layout:before.captionChanges?.layout,modelLayout:before.captionChanges?.modelLayout}}:cut;
      const next=await regroup(staged);
      const changed=signature(next)!==signature(before);
      if(changed){
        const install=async(p:typeof before)=>{
          const selected=project.getState().selected;
          if(!count&&!adoptAll){project.setState({captionChanges:p.captionChanges});return;}
          clearEditor();
          project.setState({clips:p.clips,backgrounds:p.backgrounds,recordingLinks:p.recordingLinks,captionChanges:p.captionChanges});
          if(selected)await selectClip(selected,true);
        };
        const previous=signature(before);
        try{await install(next);}catch(error){await install(before);throw error;}
        const completed=signature(project.getState());
        recordEdit({valid:redo=>signature(project.getState())===(redo?previous:completed),apply:async redo=>{
          await install(redo?next:before);
          const report=result.getState().report;
          if(report?.before===before){
            result.setState({report:{...report,accepted:redo?accepted:cached?.accepted??[],undone:!redo}});
            spoken.setState({applied:redo?count:cached?.accepted.length??0});
          }
        }});
      }
      spoken.setState({applied:count,adoption:adoptAll&&changed?timelineHistory.getState().undo.at(-1):undefined});
      result.setState({rows:[],baseline:"",report:{ids:[...ids],before,source:corrected,rows:reviewed.rows,accepted,completed:signature(project.getState())}});
    }else if(rough){
      const before=project.getState(),next=await regroup(before);
      if(before.captionChanges!==next.captionChanges){
        project.setState({captionChanges:next.captionChanges});
        recordEdit({valid:redo=>project.getState().captionChanges===(redo?before:next).captionChanges,
          apply:redo=>project.setState({captionChanges:(redo?next:before).captionChanges})});
      }
    }
    project.setState({smoothSeams:true});
    if (rough && model) {
      mark("章节分析");progress("章节分析");
      await runChapters(signal,true);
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
