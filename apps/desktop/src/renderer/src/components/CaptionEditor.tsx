import {t} from "../interface-language";
import {useMemo,useState} from "react";
import {editCaption,timelineCues,type TimelineCue,type Transcript} from "@roughcut/core/pure";
import {project,updateClip} from "../project";
import {perform,selectClip} from "../project-actions";
import {useStore} from "../store";
import {fmtTime} from "../util";

type Entry=TimelineCue & {clip:string|null;time:number};
type Change={clip:string|null;before:Transcript;after:Transcript};
function planOf(clip:string|null){
  return clip===project.getState().selected?useStore.getState().plan:project.getState().clips.find(c=>c.id===clip)?.plan;
}
function write(clip:string|null,transcript:Transcript){
  const base=planOf(clip);if(!base)return;
  const plan={...base,transcript};
  if(clip===project.getState().selected)useStore.setState({plan});
  else if(clip)updateClip(clip,{plan});
}
export function CaptionEditor(){
  const clips=project(p=>p.clips),selected=project(p=>p.selected);
  const plan=useStore(s=>s.plan),busy=useStore(s=>!!s.asrBusy);
  const [find,setFind]=useState(""),[replacement,setReplacement]=useState("");
  const [undo,setUndo]=useState<Change[]>([]);
  const rows=useMemo(()=>{
    let offset=0;
    const entries:Entry[]=[];
    for(const clip of clips.length?clips:[{id:null,plan}]){
      const base=clip.id===selected?plan:clip.plan;
      if(!base)continue;
      for(const cue of timelineCues(base))entries.push({...cue,clip:clip.id,time:offset+cue.outputStart});
      offset+=base.stats.outputDuration;
    }
    return entries;
  },[clips,selected,plan]);
  const visible=find?rows.filter(c=>c.text.includes(find)):rows;
  const matches=find?visible.reduce((n,c)=>n+c.text.split(find).length-1,0):0;
  function change(entries:Entry[],transform:(s:string)=>string,batch=false){
    const changes=new Map<string|null,Change>();
    for(const cue of entries){
      const before=planOf(cue.clip)?.transcript;if(!before)continue;
      let entry=changes.get(cue.clip);
      if(!entry){entry={clip:cue.clip,before,after:{...before,cueEdits:{...before.cueEdits}}};changes.set(cue.clip,entry);}
      const next=transform(cue.text);
      const source=before.segments.find(r=>r.id===cue.id);
      if(source && source.start===cue.start && source.end===cue.end && !before.boundaries?.some(m=>m.accepted&&(m.next===cue.id||m.previous===cue.id))){
        entry.after.segments=entry.after.segments.map(r=>r.id===cue.id?editCaption(r,next):r);
        delete entry.after.cueEdits![cue.key];
      }else entry.after.cueEdits![cue.key]=next;
    }
    for(const c of changes.values())write(c.clip,c.after);
    setUndo(batch?[...changes.values()]:[]);
  }
  async function locate(cue:Entry){
    useStore.getState().stopPlayback();
    if(cue.clip && cue.clip!==project.getState().selected)await selectClip(cue.clip);
    if(project.getState().selected===cue.clip)useStore.getState().seek(cue.start);
  }
  return <section className="panel card caption-editor" aria-label={t("主轨字幕编辑")}>
    <div className="caption-search"><label>{t("查找")}<input value={find} onChange={e=>setFind(e.target.value)}/></label>
    <label>{t("替换为")}<input value={replacement} onChange={e=>setReplacement(e.target.value)}/></label>
    <button className="btn primary" disabled={busy||!matches||find===replacement} onClick={()=>change(visible,s=>s.split(find).join(replacement),true)}>{t("全部替换")}</button></div>
    <div className="caption-count" aria-live="polite">{find?((visible.length) + t(" 条字幕 · 匹配 ") + (matches) + t(" 处")):(t("主轨 · ") + (rows.length) + t(" 条字幕"))}
    {!!undo.length&&undo.every(c=>planOf(c.clip)?.transcript===c.after)&&<button className="btn small" disabled={busy} onClick={()=>{for(const c of undo)write(c.clip,c.before);setUndo([])}}>{t("撤销替换")}</button>}</div>
    {visible.map(c=><div className="caption-row" key={c.clip+":"+c.key}>
      <button className="btn small mono" title={t("定位到主轨时间")} onClick={()=>perform(locate(c))}>{fmtTime(c.time)}</button>
      <input aria-label={(t("第 ") + (c.id) + t(" 条字幕"))} value={c.text} disabled={busy} onChange={e=>change([c],()=>e.target.value)}/>
      {c.partial&&<small>{t("边界需试听")}</small>}</div>)}
  </section>;
}
