import {useRef,useState,useEffect} from "react";
import {project,type Project} from "../project";
import {clearEditor,selectClip} from "../project-actions";
import {recordEdit} from "../timeline-history";
import {applyFillers,auditionParts,cleanCandidate,recallFillers,fillerCandidates,voicedGaps,type Filler} from "../filler-cuts";
import {llmConfigOf,useStore} from "../store";
import {t} from "../interface-language";
import {fmtTime} from "../util";
type Row={cut:Filler;safe:boolean;reason:string;keep?:boolean};
const signature=(p:Project)=>JSON.stringify([p.clips.map(c=>[c.id,c.plan,c.speeds]),p.backgrounds,p.captionChanges]);
export function FillerReview(){
  const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const baseline=useRef(""),player=useRef<HTMLAudioElement|null>(null);
  useEffect(()=>()=>player.current?.pause(),[]);
  async function review(){
    setBusy(true);setRows([]);setMessage("");
    try{
      const p=project.getState();baseline.current=signature(p);
      const model=llmConfigOf(useStore.getState().settings);
      if(!model)throw Error(t("请先连接审查模型"));
      const candidates:Filler[]=fillerCandidates(p);
      const waves=new Map<string,Awaited<ReturnType<typeof window.roughcut.trackOverview>>>();
      for(const clip of p.clips){
        const path=clip.plan?.confirmedStage?.original??clip.plan?.input.path;
        if(path&&!waves.has(path))waves.set(path,await window.roughcut.trackOverview(path,"wave"));
      }
      let windows=0;
      const recovered=await recallFillers(p,candidates,(path,parts)=>{
        setMessage(t("正在复核句内发声")+" · "+ ++windows);
        return window.roughcut.fillerAudio(path,parts,true);
      },waves);
      setMessage("");
      const uncertain=recovered.filter(c=>c.listenOnly);
      candidates.push(...recovered.filter(c=>!c.listenOnly));
      const gaps=voicedGaps(p,waves);
      for(const gap of gaps){
        try{
          const result=await window.roughcut.fillerAudio(gap.path,[{start:gap.left,end:gap.right,rate:1}],true);
          if(result.text.trim())gap.phrase=result.text.trim();
        }catch{
          // Keep unidentified voiced intervals available for manual audition.
        }
      }
      const listening:Row[]=[
        ...uncertain.map(cut=>({cut,safe:false,reason:t("词界未确认，请试听句内是否有犹豫音")})),
        ...gaps.map(cut=>({cut,safe:false,reason:t("无字幕发声，请核对整段")}))
      ];
      setRows(listening);
      const verdicts=candidates.length?await window.roughcut.fillerReview(candidates.map((c,id)=>({id,start:c.a,end:c.b,dropped:false,
        text:JSON.stringify({上下文:c.context,目标句:c.sentence,候选:c.phrase})})),model):[];
      const found=verdicts.flatMap(v=>{

        const cut=candidates[v.id],wave=waves.get(cut.path);
        const safe=v.verdict==="drop" && !!wave?.peaks && cleanCandidate(cut,wave.peaks,wave.hop);
        return [{cut,safe,keep:v.verdict==="keep",reason:safe?v.reason:v.reason+" · "+t("切口需试听")}];
      });
      setRows([...found,...listening].sort((a,b)=>a.cut.a-b.cut.a));
      if(!found.length&&!gaps.length&&!uncertain.length)setMessage(t("没有待处理候选"));
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function act(selected:Row[],after?:boolean){
    const before=project.getState();
    if(signature(before)!==baseline.current){setRows([]);setMessage(t("工程已变化，请重新检查"));return;}
    setBusy(true);
    try{
      player.current?.pause();
      if(after!==undefined){
        const cut=selected[0].cut;
        const result=await window.roughcut.fillerAudio(cut.path,auditionParts(before,cut,after));
        player.current=new Audio("data:audio/wav;base64,"+result.audio);await player.current.play();return;
      }
      const next=applyFillers(before,selected.map(r=>r.cut));
      async function install(p:Project){
        clearEditor();project.setState({clips:p.clips,backgrounds:p.backgrounds,captionChanges:p.captionChanges,recordingLinks:p.recordingLinks});
        if(p.selected)await selectClip(p.selected);
      }
      await install(next);
      const completed=project.getState();
      recordEdit({valid:redo=>signature(project.getState())===signature(redo?before:completed),apply:redo=>install(redo?completed:before)});
      setRows([]);setMessage(t("已贯穿剪切"));
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  return <details><summary>{t("口语词贯穿剪")}</summary>
    <button disabled={busy} onClick={review}>{t("检查口语词")}</button>
    <button disabled={busy||!rows.some(r=>r.safe)} onClick={()=>act(rows.filter(r=>r.safe))}>{t("采纳全部推荐")}</button>
    <p role="status">{busy?(message||t("处理中")):message}</p>
    {([false,true] as const).map(kept=>{
      const group=rows.filter(r=>!!r.keep===kept);
      const items=group.map(r=><div key={r.cut.clip+":"+r.cut.start+":"+r.cut.phrase}>
      <strong style={{color:r.safe?undefined:"#ffd367"}}>{fmtTime(r.cut.a)} · {r.cut.phrase} · {r.safe?t("推荐删除"):t("需试听")}</strong>
      <small>{r.reason}</small>
      <button disabled={busy} onClick={()=>act([r],false)}>{t("试听原句")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r],true)}>{t("试听试剪")}</button>
      <button disabled={busy||r.cut.listenOnly} onClick={()=>act([r])}>{t("采纳贯穿剪")}</button>
    </div>);
      return kept?group.length>0&&<details key="keep"><summary>{t("模型建议保留，可展开试听")} ({group.length})</summary>{items}</details>:<div key="review">{items}</div>;
    })}</details>;
}
