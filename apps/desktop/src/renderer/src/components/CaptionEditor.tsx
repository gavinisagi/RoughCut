import {clipDuration,speedParts,toOutput} from "@roughcut/core/pure";
import {useEffect,useRef,useMemo,useState} from "react";
import {t} from "../interface-language";
import {project} from "../project";
import {captionCandidates,modelLayout} from "../caption-model";
import {checkedModel} from "../model-health";
import {sourceCues,organizeCaptions,editCaptions,emptyChanges,type CaptionChanges,projectCues,type EditorCue,type Subtitle} from "../project-captions";
import {perform} from "../project-actions";
import {httpReviewConfig,llmConfigOf,useStore} from "../store";
import {clipStart} from "../presenter-storage";
import {locate} from "../background";
import {recordEdit,restoreEdit,timelineHistory} from "../timeline-history";

function seconds(value:string){
  if(!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(value.trim()))return NaN;
  return value.trim().split(":").reduce((n,part)=>n*60+Number(part),0);
}
function timestamp(time:number){
  const ms=Math.round(time*1000);
  return Math.floor(ms/60000)+":"+((ms%60000)/1000).toFixed(3).padStart(6,"0");
}
function TimeField({value,label,commit}:{value:number;label:string;commit:(time:number)=>boolean}){
  const [draft,setDraft]=useState<string|null>(null);
  return <input aria-label={label} className="mono" value={draft??timestamp(value)}
    onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==null)commit(seconds(draft));setDraft(null);}}
    onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}/>;
}
export function CaptionEditor(){
  const {clips,captionChanges}=project();
  const [running,setRunning]=useState(false);
  const [status,setStatus]=useState<{message:string;owner?:CaptionChanges}>();
  const notice=status?.owner===captionChanges?status?.message:"";
  const setNotice=(message:string)=>setStatus({message,owner:project.getState().captionChanges});
  const request=useRef<string|null>(null);
  const busy=useStore(s=>!!s.asrBusy)||running;
  function cancel(){
    if(request.current)window.roughcut.cancelCaptionGroups(request.current);
    request.current=null;
  }
  useEffect(()=>()=>cancel(),[]);
  useEffect(()=>{
    if(request.current){cancel();setRunning(false);}
  },[clips,captionChanges]);
  const rows=useMemo(()=>projectCues(clips,captionChanges),[clips,captionChanges]);
  const duration=clips.reduce((n,c)=>n+clipDuration(c),0);
  const [find,setFind]=useState(""),[replacement,setReplacement]=useState(""),[error,setError]=useState("");
  const [lastReplace,setLastReplace]=useState<typeof captionChanges>();
  const visible=find?rows.filter(c=>c.text.includes(find)):rows;
  const loaded=useStore(s=>s.installedClipId),playhead=useStore(s=>s.playhead);
  const clip=clips.find(c=>c.id===loaded);
  const clock=useMemo(()=>clipStart(clips,loaded??""),[clips,loaded])+
    toOutput(useMemo(()=>speedParts(clip?.plan?.keepSegments??[],clip?.speeds),[clip]),playhead);
  const current=loaded?visible.find(c=>c.start<=clock && clock<c.end)?.key:undefined;
  const activeRow=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const row=activeRow.current;
    if(row && !document.activeElement?.matches(".caption-editor :is(input,textarea):focus"))
      row.scrollIntoView({behavior:"smooth",block:"center",inline:"nearest"});
  },[current]);
  const matches=find?visible.reduce((n,c)=>n+c.text.split(find).length-1,0):0;
  function edit(changes:{prior?:EditorCue;next?:Subtitle}[],replace=false){
    commit(editCaptions(clips,captionChanges??emptyChanges,rows,changes),replace);
  }
  const lastEdit=timelineHistory(h=>h.undo.at(-1));
  const [organized,setOrganized]=useState<typeof lastEdit>();
  async function organize(){
    if(request.current)return;
    const id=crypto.randomUUID();
    request.current=id;setRunning(true);setError("");setNotice("");
    const current=()=>request.current===id&&project.getState().clips===clips&&
      project.getState().captionChanges===captionChanges;
    const base=captionChanges??emptyChanges;
    try{
      const raw=sourceCues(clips,base,true);
      const {input,owners}=captionCandidates(raw);
      const settings=useStore.getState().settings;
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(
        [input,owners.map(i=>raw[i].source),settings.reviewProvider,settings.llmModel])));
      const fingerprint=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
      if(!current())return;
      if(base.modelLayout?.fingerprint===fingerprint){setNotice(t("已复用上次 AI 分组"));return;}
      let after:CaptionChanges|undefined;
      let message=t("模型不可用，已使用本地整理");
      if(input.units.length>input.required.length){
        await checkedModel(settings.reviewProvider==="http"&&settings.llmKey.trim()?httpReviewConfig(settings):"codex");
        if(!current())return;
        const config=llmConfigOf(settings);
        if(config){
          try{
            const decision=await window.roughcut.captionGroups(id,input,config);
            if(!current())return;
            after={...base,layout:undefined,modelLayout:modelLayout(raw,decision,fingerprint)};
            message=t("AI 已按原时间戳整理");
          }catch{message=t("AI 分组失败，已使用本地整理");}
        }
      }else message=t("没有可供 AI 合并的时间段");
      if(!current())return;
      if(!after&&base.modelLayout){setNotice(t("未取得新分组，保留上次结果"));return;}
      after??=organizeCaptions(clips,base);
      if(after.modelLayout||JSON.stringify(after.layout)!==JSON.stringify(base.layout??[])){
        commit(after);setOrganized(timelineHistory.getState().undo.at(-1));
      }
      setNotice(message);
    }catch{if(current())setError(t("整理失败，未修改字幕"));}
    finally{if(request.current===id){request.current=null;setRunning(false);}}
  }
  function commit(after:CaptionChanges,replace=false){
    const before=project.getState().captionChanges;
    project.setState({captionChanges:after});
    recordEdit({valid:redo=>project.getState().captionChanges===(redo?before:after),
      apply:redo=>project.setState({captionChanges:redo?after:before})});
    setNotice("");setError("");setLastReplace(replace?after:undefined);
  }
  function merge(previous:EditorCue,current:EditorCue){
    const first=previous.text.trimEnd(),second=current.text.trimStart();
    const space=/[\p{Script=Latin}\p{Number}]$/u.test(first) && /^[\p{Script=Latin}\p{Number}]/u.test(second) ? " " : "";
    edit([
      {prior:previous,next:{...previous,text:first+space+second,end:Math.max(previous.end,current.end)}},
      {prior:current},
    ]);
  }
  function retime(c:EditorCue,start:number,end:number){
    if(!(start>=0&&end>start&&end<=duration+.000001)){setError(t("时间须在成片内，结束时间须晚于开始时间"));return false;}
    if(start!==c.start||end!==c.end)edit([{prior:c,next:{...c,start,end}}]);
    return true;
  }
  function add(){
    const selected=project.getState().selected;
    let position=0;
    for(const c of clips){if(c.id===selected){position+=toOutput(speedParts(c.plan?.keepSegments??[],c.speeds),useStore.getState().playhead);break;}position+=clipDuration(c);}
    const start=Math.min(position,Math.max(0,duration-1));
    setFind("");edit([{next:{key:crypto.randomUUID(),start,end:Math.min(duration,start+2),text:""}}]);
  }
  return <section className="panel card caption-editor" aria-label={t("主轨字幕编辑")}>
    <div className="caption-search"><label>{t("查找")}<input value={find} onChange={e=>setFind(e.target.value)}/></label>
    <label>{t("替换为")}<input value={replacement} onChange={e=>setReplacement(e.target.value)}/></label>
    <button className="btn primary" disabled={busy||!matches||find===replacement} onClick={()=>edit(visible.map(c=>({prior:c,next:{...c,text:c.text.split(find).join(replacement)}})),true)}>{t("全部替换")}</button></div>
    <div className="caption-count">{visible.length}{t(" 条字幕")}{find&&(" · "+t("匹配 ")+matches+t(" 处"))}
    {running?<button className="btn small" onClick={()=>{cancel();setRunning(false);}}>{t("取消整理")}</button>
      :organized&&organized===lastEdit
      ?<button className="btn small" disabled={busy} onClick={()=>perform(restoreEdit(false))}>{t("撤销整理")}</button>
      :<button className="btn small" disabled={busy||!!find||!rows.length} onClick={organize}>{t("自动整理")}</button>}
    <button className="btn small" disabled={busy||duration<=0} onClick={add}>{t("添加字幕")}</button>
    {lastReplace&&lastReplace===captionChanges&&<button className="btn small" onClick={()=>perform(restoreEdit(false))}>{t("撤销替换")}</button>}</div>
    {(running||notice)&&<small role="status">{running?t("正在按 Whisper 时间戳分组…"):notice}</small>}
    {error&&<p role="alert">{error}</p>}
    {visible.map((c,index)=><div className={"caption-row"+(current===c.key?" playing-cue":"")+(c.needsReview||c.overBudget?" review-cue":"")} ref={current===c.key?activeRow:undefined} aria-current={current===c.key?"time":undefined} key={c.key}>
      {c.overBudget&&<small className="cue-warning">{t("字数过多或时间过短，请核对断句")}</small>}
      {c.needsReview&&<small className="cue-warning">{t("切点经过此句，请核对字幕")}</small>}
      {captionChanges?.modelLayout
        ?<textarea aria-label={t("字幕文字")} rows={1} value={c.text} disabled={busy}
          onChange={e=>edit([{prior:c,next:{...c,text:e.target.value.replace(/[\r\n]+/g," ")}}])}/>
        :<input aria-label={t("字幕文字")} value={c.text} disabled={busy} onChange={e=>edit([{prior:c,next:{...c,text:e.target.value}}])}/>}
      <div className="caption-times"><TimeField label={t("开始时间")} value={c.start} commit={start=>retime(c,start,c.end)}/> – <TimeField label={t("结束时间")} value={c.end} commit={end=>retime(c,c.start,end)}/>
      <button className="btn small" title={t("定位到主轨时间")} onClick={()=>perform(locate(c.start))}>▶</button>
      <button className="btn small caption-merge" disabled={busy||!!find||index===0}
        title={find?t("清空查找后可合并相邻字幕"):undefined} onClick={()=>merge(visible[index-1],c)}>{t("合并到上一条")}</button>
      <button className="btn small" disabled={busy} onClick={()=>edit([{prior:c}])}>{t("删除字幕")}</button></div></div>)}
  </section>;
}
