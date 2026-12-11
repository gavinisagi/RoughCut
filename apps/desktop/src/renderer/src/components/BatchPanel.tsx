import {rippleBackgroundVideo} from "../recording-links";
import {recordEdit} from "../timeline-history";
import {selectedClips,t} from "../interface-language";
import {roughStagePreview} from "@roughcut/core/pure";
import {project} from "../project";
import {roughDraft,useDraftRevision,previewRough} from "../rough-draft";
import {useEffect,useState} from "react";
import {batch,runBatch} from "../batch-edit";
import {useStore} from "../store";
import {RoughFields,RoughFooter} from "./ParamsPanel";
export function BatchPanel({ids}:{ids:string[]}) {
  const [params,setParams]=useState(()=>useStore.getState().params);
  const running=batch(s=>s.running);
  const busy=useStore(s=>!!(s.loading||s.asrBusy));
  useDraftRevision();
  const clips=project(p=>p.clips);
  const ready=clips.filter(c=>ids.includes(c.id)&&c.plan&&roughDraft(c.plan)&&JSON.stringify(roughDraft(c.plan)?.params)===JSON.stringify(params));
  const seconds=ready.reduce((sum,c)=>sum+roughStagePreview(roughDraft(c.plan)!).removed,0);
  const [confirm,setConfirm]=useState(false);
  function apply(){
    const before=project.getState();
    const clips=before.clips.map(c=>{
      const draft=ready.some(r=>r.id===c.id)?roughDraft(c.plan):undefined;
      return draft?{...c,plan:draft}:c;
    });
    const after={clips,...rippleBackgroundVideo(before,clips)};
    const install=(snapshot:Pick<typeof before,"clips"|"backgrounds"|"recordingLinks">)=>{
      project.setState({clips:snapshot.clips,backgrounds:snapshot.backgrounds,recordingLinks:snapshot.recordingLinks});
      const plan=snapshot.clips.find(c=>c.id===project.getState().selected)?.plan;
      if(plan)useStore.setState({plan,params:plan.params});
    };
    install(after);
    recordEdit({
      valid:redo=>{
        const current=project.getState(), expected=redo?before:after;
        return current.backgrounds===expected.backgrounds&&current.clips.length===expected.clips.length&&
          current.clips.every((c,i)=>c.id===expected.clips[i].id&&c.plan===expected.clips[i].plan);
      },
      apply:redo=>install(redo?after:before)
    });
    setConfirm(false);
  }
  const [changed,setChanged]=useState(false);
  useEffect(()=>{
    if(!changed||!ids.some(id=>roughDraft(project.getState().clips.find(c=>c.id===id)?.plan)))return;
    let live=true;
    const timer=setTimeout(async()=>{
      for(const id of ids){
        const base=project.getState().clips.find(c=>c.id===id)?.plan;
        if(!live||!base)return;
        try{
          const draft=await window.roughcut.recomputeClip(base,params);
          if(live&&project.getState().clips.find(c=>c.id===id)?.plan===base)previewRough(base,draft);
        }catch(error){if(live)useStore.setState({error:String(error)});}
      }
    },250);
    return ()=>{live=false;clearTimeout(timer);};
  },[ids,params,changed]);
  if(!ids.length)return <div className="empty-state">{t("请选择主轨片段")}</div>;
  return <section className="batch-panel panel card">
    <div className="rough-scroll"><h3>{selectedClips(ids.length)}</h3>
    <RoughFields params={params} setParam={(key,value)=>{setChanged(true);setConfirm(false);setParams(p=>({...p,[key]:value}));}}/>
    </div><RoughFooter dock={!!ready.length}>
    {!confirm&&<div className="batch-actions">{(["粗剪"] as const).map(action=>
      <button key={action} className="btn primary" disabled={running||busy}
        onClick={()=>void runBatch(ids,action,params)}>{t("分析停顿")}</button>)}</div>}
    {!!ready.length&&<div className="rough-confirm">{confirm?<><p>{t("应用到 ")}{ready.length}{t(" 段主轨，预计缩短 ")}{seconds.toFixed(2)}{t(" 秒？")}</p><button className="btn" onClick={()=>setConfirm(false)}>{t("取消")}</button><button className="btn primary" disabled={running||busy} onClick={apply}>{t("应用到主轨")}</button></>:<><span>{ready.length}{t(" 段 · 预计缩短 ")}{seconds.toFixed(2)}{t(" 秒")}</span><button className="btn primary" disabled={running||busy} onClick={()=>setConfirm(true)}>{t("确认粗剪")}</button></>}</div>}
    </RoughFooter>
  </section>;
}
