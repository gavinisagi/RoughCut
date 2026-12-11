import {create} from "zustand";
import {project,type Project} from "./project";
import {llmConfigOf,useStore} from "./store";
import {cleanCandidate,recallFillers,fillerCandidates,voicedGaps,sentenceCandidates,locateAnchor,resolveEdges,type Filler} from "./filler-cuts";
import {t} from "./interface-language";
export type Row={cut:Filler;safe:boolean;reason:string;keep?:boolean};
export const signature=(p:Project)=>JSON.stringify([p.clips.map(c=>[c.id,c.plan,c.speeds]),p.backgrounds,p.captionChanges]);
export const result=create<{rows:Row[];baseline:string;unified:boolean}>(()=>({rows:[],baseline:"",unified:false}));
export async function reviewTogether(ids:string[],check:()=>void,progress:(s:string)=>void){
  const p=project.getState(),baseline=signature(p);
  const model=llmConfigOf(useStore.getState().settings);
  if(!model)throw Error(t("请先连接审查模型"));
  const candidates:Filler[]=fillerCandidates(p).filter(c=>ids.includes(c.clip));
  const waves=new Map<string,Awaited<ReturnType<typeof window.roughcut.trackOverview>>>();
  for(const clip of p.clips.filter(c=>ids.includes(c.id))){
    const path=clip.plan?.confirmedStage?.original??clip.plan?.input.path;
    if(path&&!waves.has(path))waves.set(path,await window.roughcut.trackOverview(path,"wave"));
  }
  const clocks=new Map<string,{text:string;start:number;end:number}[]>();
  let windows=0;
  const recovered=await recallFillers(p,candidates,(path,parts)=>{
    check();progress("正在复核句内发声 · "+ ++windows);
    return window.roughcut.fillerAudio(path,parts,true);
  },waves,ids,(clip,words)=>clocks.set(clip,[...(clocks.get(clip)??[]),...words]));
  check();
  candidates.push(...recovered);
  const gaps=voicedGaps(p,waves).filter(c=>ids.includes(c.clip));
  for(const gap of gaps){
    try{
      const result=await window.roughcut.fillerAudio(gap.path,[{start:gap.left,end:gap.right,rate:1}],true);
      if(result.text.trim())gap.phrase=result.text.trim();
    }catch{
      // Keep unidentified voiced intervals available for manual audition.
    }
  }
  const listening:Row[]=[
    ...gaps.map(cut=>({cut:{...cut,listenOnly:true},safe:false,reason:t("无字幕发声，请核对整段")}))
  ];
  for(const sentence of sentenceCandidates(p,ids)){
    const alignedWords=clocks.get(sentence.clip)?.filter(w=>w.start>=sentence.start&&w.end<=sentence.end);
    candidates.push({...sentence,alignedWords,timingSource:alignedWords?.length?"qwen":undefined});
  }
  check();
  candidates.sort((a,b)=>a.a-b.a||b.b-a.b);
  const rows=candidates.map((c,id)=>{
    const wave=waves.get(c.path);
    const evidence={
      类型:c.phrase===c.sentence?"整句":"词组",对齐:c.timingSource,
      句内逐字秒:c.alignedWords?.map(w=>[w.text,+(w.start-c.start).toFixed(3),+(w.end-c.start).toFixed(3)]),
      仅供试听:!!c.listenOnly,工程范围秒:[c.a,c.b],相邻间隔秒:[c.leftSpace,c.rightSpace],
      波形切口:wave?.peaks?(cleanCandidate(c,wave.peaks,wave.hop)?"两侧独立":"需复核"):undefined,
      上下文:c.context,目标句:c.sentence,候选:c.phrase
    };
    return {id,start:c.a,end:c.b,dropped:false,text:JSON.stringify(evidence)};
  });
  const verdicts=rows.length?await window.roughcut.fillerReview(rows,model):[];
  if(new Set(verdicts.map(v=>v.id)).size!==candidates.length||verdicts.length!==candidates.length)throw Error("模型返回的段落编号不完整");
  const found=verdicts.flatMap(v=>{

    const candidate=candidates[v.id];
    const raw=v.anchor?locateAnchor(p,candidate,v.anchor):candidate;
    const wave=waves.get(raw.path);
    const proposed=wave?.peaks?resolveEdges(raw,wave.peaks,wave.hop):raw;
    const plan=p.clips.find(c=>c.id===raw.clip)?.plan;
    const cut=plan?.keepSegments.some(([a,b])=>a<=proposed.start&&proposed.end<=b)?proposed:raw;
    const safe=v.verdict==="drop" && !!wave?.peaks && cleanCandidate(cut,wave.peaks,wave.hop);
    return [{cut,safe,keep:v.verdict==="keep",reason:safe?v.reason:v.reason+" · "+t("切口需试听")}];
  });
  check();
  if(signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
  result.setState({rows:[...found,...listening].sort((a,b)=>a.cut.a-b.cut.a),baseline,unified:true});
  if(!found.length&&!gaps.length)progress(t("没有待处理候选"));
}
