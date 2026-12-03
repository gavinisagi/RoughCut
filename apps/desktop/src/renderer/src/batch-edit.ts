import {previewRough} from "./rough-draft";
import {create} from "zustand";
import {captionText, roughStagePreview, withTranscript, type AnalysisParams, type CutPlan} from "@roughcut/core/pure";
import {project, updateClip} from "./project";
import {flushCutParams, llmConfigOf, useStore, type AppSettings} from "./store";
import {basename} from "./util";

type Action = "粗剪" | "精剪";
type Row = {id:string; label:string; status:"等待"|"处理中"|"完成"|"失败"|"跳过"; detail?:string};
interface Batch {
  selection:string[]|null;
  running:boolean;
  rows:Row[];
  action:Action;
  params?:AnalysisParams;
}
export const batch=create<Batch>(()=>({selection:null,running:false,rows:[],action:"粗剪"}));

async function review(plan:CutPlan,settings:AppSettings) {
  const transcript=plan.transcript;
  if (!transcript) throw Error("请先转写此片段");
  if (!transcript.proofread) throw Error("请先完成字幕校对");
  const [start,end]=plan.sourceRange??[0,plan.input.durationSec];
  const rows=transcript.segments.filter(s=>s.text && !s.dropped && s.start>=start && s.end<=end &&
    plan.keepSegments.some(([a,b])=>s.start<b && s.end>a)).map(s=>({...s,text:captionText(s)}));
  if (!rows.length) throw Error("片段范围内没有可审查的完整转写");
  const model=llmConfigOf(settings);
  if (!model) throw Error("请先配置语义分析模型");
  const verdicts=await window.roughcut.llmReviewRun(rows,model,plan,{
    binary:settings.whisperCli||undefined,model:settings.whisperModel||undefined,language:settings.language
  },crypto.randomUUID(),true);
  const decisions=new Map(verdicts.map(v=>[v.id,v]));
  const segments=transcript.segments.map(s=>decisions.has(s.id)?{...s,...decisions.get(s.id)}:s);
  return {plan:withTranscript(plan,{...transcript,segments,reviewedBy:model==="codex"?"codex":model.model}),
    detail:verdicts.filter(v=>v.verdict!=="keep").length+" 条候选"};
}

export async function runBatch(ids:string[],action:Action,params:AnalysisParams,retry=false) {
  if(batch.getState().running || useStore.getState().loading || useStore.getState().asrBusy)return;
  flushCutParams();
  const settings=useStore.getState().settings;
  const {clips,assets}=project.getState();
  const targets=clips.filter(c=>ids.includes(c.id));
  const rows:Row[]=targets.map(c=>({id:c.id,status:"等待",
    label:(clips.indexOf(c)+1)+" · "+basename(assets.find(a=>a.id===c.asset)!.media.path)}));
  const setRow=(id:string,status:Row["status"],detail?:string)=>batch.setState(b=>({
    rows:b.rows.map(row=>row.id===id?{...row,status,detail}:row)
  }));
  batch.setState({action,params,running:true,rows:retry?batch.getState().rows.map(r=>rows.find(n=>n.id===r.id)??r):rows});
  try {
    for(const clip of targets){
      const previous=clip.plan;
      const current=()=>project.getState().clips.find(c=>c.id===clip.id)?.plan===previous;
      try {
        if(!previous)throw Error("请重新定位素材");
        if(!current()){setRow(clip.id,"跳过","片段已移除或修改");continue;}
        setRow(clip.id,"处理中");
        let next:CutPlan,detail:string;
        if(action==="粗剪"){
          next=await window.roughcut.recomputeClip(previous,params);
          const preview=roughStagePreview(next);
          detail=preview.count+" 处停顿 · 剪后 "+preview.duration.toFixed(2)+" 秒";
        }else {
          const result=await review(previous,settings);
          next=result.plan; detail=result.detail;
        }
        const active=project.getState().selected===clip.id;
        if(!current() || (active && (useStore.getState().loading || useStore.getState().plan!==previous))){
          setRow(clip.id,"跳过","片段已移除或修改");continue;
        }
        if(action==="粗剪")previewRough(previous,next);
        else if(active)useStore.setState({plan:next,params:next.params});
        else updateClip(clip.id,{plan:next});
        setRow(clip.id,"完成",detail);
      }catch(error){setRow(clip.id,"失败",error instanceof Error?error.message:String(error));}
    }
  }finally{batch.setState({running:false});}
}
