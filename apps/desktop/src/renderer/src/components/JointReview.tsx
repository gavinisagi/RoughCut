import {useRef,useState,useEffect} from "react";
import {project,type Project} from "../project";
import {clearEditor,selectClip} from "../project-actions";
import {recordEdit} from "../timeline-history";
import {auditionParts} from "../filler-cuts";

import {t,useInterfaceLanguage} from "../interface-language";
import {fmtTime} from "../util";
import {result,reviewTogether,signature,type Row} from "../unified-review";
import {autoSpokenCuts} from "../auto-spoken-cuts";
export function JointReview({ids}:{ids:string[]}){
  const {rows:stored,baseline,report}=result();
  const en=useInterfaceLanguage(s=>s.language==="en");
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
        const result=await window.roughcut.fillerAudio(cut.path,cut.joinedAudio??auditionParts(before,cut,after));
        player.current=new Audio("data:audio/wav;base64,"+result.audio);await player.current.play();return;
      }
      const {next,count}=autoSpokenCuts(before,selected.map(r=>r.cut));
      if(count!==selected.length)throw Error(t("字幕或选区已变化，请重新审查"));
      async function install(p:Project){
        clearEditor();project.setState({clips:p.clips,backgrounds:p.backgrounds,captionChanges:p.captionChanges,recordingLinks:p.recordingLinks});
        if(p.selected)await selectClip(p.selected);
      }
      try{await install(next);}catch(error){await install(before);throw error;}
      const completed=project.getState();
      recordEdit({valid:redo=>signature(project.getState())===signature(redo?before:completed),apply:redo=>install(redo?completed:before)});
      setRows([]);setMessage(t("已采纳剪切"));
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function listenRecorded(row:Row,after:boolean){
    if(!report)return;
    setBusy(true);
    try{
      player.current?.pause();
      const cut=row.cut;
      const audio=await window.roughcut.fillerAudio(cut.path,cut.joinedAudio??auditionParts(report.before,cut,after));
      player.current=new Audio("data:audio/wav;base64,"+audio.audio);
      await player.current.play();
    }catch(error){setMessage(String(error));}finally{setBusy(false);}
  }
  return <details open><summary>{t("审查结果")}</summary>
    {report&&<section className="semantic-record" aria-label={en?"Edit record":"剪辑记录"}>
      <p>{en?"Automatically cut":"已自动剪除"} {report.accepted.length} {en?"":"处"}</p>
      {!report.rows.length&&<p>{t("没有待处理候选")}</p>}
      {report.rows.map((row,i)=><div key={row.cut.clip+":"+row.cut.a+":"+i}>
        <strong>{fmtTime(row.cut.a)} – {fmtTime(row.cut.b)} · {row.cut.gap?t("收紧停顿"):t("重说")} · {row.cut.phrase}</strong>
        <p>{report.undone&&row.safe?t("已撤销"):report.accepted.includes(row.cut)?(en?"Cut":"已剪除"):(en?"Kept":"已保留")} · {row.reason}
          {!report.undone&&row.safe&&!report.accepted.includes(row.cut)&&" · "+t("字幕或选区已变化，请重新审查")}</p>
        <button className="btn small" disabled={busy} onClick={()=>listenRecorded(row,false)}>{t("试听原句")}</button>
        {!row.cut.listenOnly&&<button className="btn small" disabled={busy} onClick={()=>listenRecorded(row,true)}>{t("试听试剪")}</button>}
      </div>)}
    </section>}
    <button className="btn small" disabled={busy} onClick={review}>{t("重新审查")}</button>
    <button disabled={busy||!rows.some(r=>r.safe)} onClick={()=>act(rows.filter(r=>r.safe).sort((a,b)=>a.cut.a-b.cut.a||b.cut.b-a.cut.b).filter((r,i,all)=>!all.slice(0,i).some(x=>x.cut.b>r.cut.a)))}>{t("采纳全部推荐")}</button>
    <p role="status">{busy?(message||t("处理中")):message}</p>
    <div>{rows.map((r,i)=><div key={r.cut.clip+":"+r.cut.start+":"+i}>
      <strong data-start={r.cut.a} data-end={r.cut.b} data-located={!r.cut.listenOnly} style={{color:r.safe?undefined:"#ffd367"}}>{fmtTime(r.cut.a)} · {r.cut.phrase} · {r.safe?t("推荐删除"):t("需试听")}</strong>
      <small>{r.reason}</small>
      <button disabled={busy} onClick={()=>act([r],false)}>{t("试听原句")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r],true)}>{t("试听试剪")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r])}>{t("采纳剪切")}</button>
    </div>)}</div>
  </details>;
}
