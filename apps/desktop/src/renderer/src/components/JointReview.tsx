import {useRef,useState,useEffect} from "react";
import {project,type Project} from "../project";
import {clearEditor,selectClip} from "../project-actions";
import {recordEdit} from "../timeline-history";
import {applyFillers,auditionParts} from "../filler-cuts";

import {t} from "../interface-language";
import {fmtTime} from "../util";
import {result,reviewTogether,signature,type Row} from "../unified-review";
import {projectRecordings} from "../recording-links";
export function JointReview({ids}:{ids:string[]}){
  const {rows:stored,baseline}=result();
  const current=project();
  const rows=signature(current)===baseline?stored:[];
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const player=useRef<HTMLAudioElement|null>(null);
  useEffect(()=>()=>player.current?.pause(),[]);
  const setRows=(rows:Row[])=>result.setState({rows});
  async function review(){
    setBusy(true);setRows([]);setMessage("");
    try{
      await reviewTogether(ids,()=>{},setMessage);
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function act(selected:Row[],after?:boolean){
    const before=project.getState();
    if(signature(before)!==baseline){setRows([]);setMessage(t("工程已变化，请重新检查"));return;}
    setBusy(true);
    try{
      player.current?.pause();
      if(after!==undefined){
        const cut=selected[0].cut;
        const result=await window.roughcut.fillerAudio(cut.path,auditionParts(before,cut,after));
        player.current=new Audio("data:audio/wav;base64,"+result.audio);await player.current.play();return;
      }
      const next=applyFillers({...before,backgrounds:[]},selected.map(r=>r.cut))
      next.recordingLinks=before.recordingLinks;
      next.backgrounds=before.recordingLinks?.length?projectRecordings(before.backgrounds,before.recordingLinks,next.clips):before.backgrounds;
      async function install(p:Project){
        clearEditor();project.setState({clips:p.clips,backgrounds:p.backgrounds,captionChanges:p.captionChanges,recordingLinks:p.recordingLinks});
        if(p.selected)await selectClip(p.selected);
      }
      await install(next);
      const completed=project.getState();
      recordEdit({valid:redo=>signature(project.getState())===signature(redo?before:completed),apply:redo=>install(redo?completed:before)});
      setRows([]);setMessage(t("已采纳剪切"));
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  return <details open><summary>{t("句子与口语词审查")}</summary>
    <button disabled={busy} onClick={review}>{t("重新审查")}</button>
    <button disabled={busy||!rows.some(r=>r.safe)} onClick={()=>act(rows.filter(r=>r.safe).sort((a,b)=>a.cut.a-b.cut.a||b.cut.b-a.cut.b).filter((r,i,all)=>!all.slice(0,i).some(x=>x.cut.b>r.cut.a)))}>{t("采纳全部推荐")}</button>
    <p role="status">{busy?(message||t("处理中")):message}</p>
    {([false,true] as const).map(kept=>{
      const group=rows.filter(r=>!!r.keep===kept);
      const items=group.map(r=><div key={r.cut.clip+":"+r.cut.start+":"+r.cut.phrase}>
      <strong style={{color:r.safe?undefined:"#ffd367"}}>{fmtTime(r.cut.a)} · {r.cut.phrase} · {r.keep?t("保留"):r.safe?t("推荐删除"):t("需试听")}</strong>
      <small>{r.reason}</small>
      <button disabled={busy} onClick={()=>act([r],false)}>{t("试听原句")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r],true)}>{t("试听试剪")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r])}>{t("采纳剪切")}</button>
    </div>);
      return kept?group.length>0&&<details key="keep"><summary>{t("模型建议保留，可展开试听")} ({group.length})</summary>{items}</details>:<div key="review">{items}</div>;
    })}</details>;
}
