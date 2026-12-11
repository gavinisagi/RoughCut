import {originalParts} from "@roughcut/core/pure";
import {create} from "zustand";
import {project,type Project} from "./project";
import {llmConfigOf,useStore} from "./store";
import {cleanCandidate,sentenceCandidates,resolveEdges,type Filler} from "./filler-cuts";
import {t} from "./interface-language";
export type Row={cut:Filler;safe:boolean;reason:string};
export const signature=(p:Project)=>JSON.stringify([p.clips.map(c=>[c.id,c.plan,c.speeds]),p.backgrounds,p.captionChanges]);
export const result=create<{rows:Row[];baseline:string;unified:boolean;report?:{before:Project;rows:Row[];accepted:Filler[]}}>(()=>({rows:[],baseline:"",unified:false}));
export async function reviewTogether(ids:string[],check:()=>void,progress:(s:string)=>void,analysis?:Map<string,import("@roughcut/core/pure").CutPlan>){
  const current=project.getState(),baseline=signature(current),model=llmConfigOf(useStore.getState().settings);
  if(!model)throw Error(t("请先连接审查模型"));
  const p={...current,clips:current.clips.map(c=>analysis?.has(c.id)?{...c,plan:analysis.get(c.id)}:c)};
  const sentences=sentenceCandidates(p,ids);
  const input=sentences.map((c,id)=>({id,start:c.a,end:c.b,text:c.sentence,dropped:false}));
  const edits=await window.roughcut.semanticAnchors(input,model);
  check();
  const waves=new Map<string,Awaited<ReturnType<typeof window.roughcut.trackOverview>>>();
  const rows:Row[]=[];
  for(const [i,edit] of edits.entries()){
    check();progress(t("对齐删减候选")+" "+(i+1)+"/"+edits.length);
    const c=sentences[edit.id],clip=p.clips.find(clip=>clip.id===c.clip)!,plan=clip.plan!;
    if(!c||c.sentence!==edit.anchor)continue;
    let cut=c;
    check();
    let safe=false;
    if(!cut.listenOnly){
      if(!waves.has(c.path))waves.set(c.path,await window.roughcut.trackOverview(c.path,"wave"));
      const wave=waves.get(c.path);
      if(wave?.peaks){
        const snapped=resolveEdges(cut,wave.peaks,wave.hop);
        if(plan.keepSegments.some(([a,b])=>a<=snapped.start&&snapped.end<=b)&&originalParts(plan,[[snapped.start,snapped.end]],clip.speeds).length===1)cut=snapped;
        safe=cleanCandidate(cut,wave.peaks,wave.hop);
      }
    }
    const row={cut,safe,reason:edit.reason+(safe?"":" · "+t(cut.listenOnly?"未定位到唯一词界":"切口需试听"))};
    const overlap=rows.findIndex(other=>other.cut.clip===cut.clip&&other.cut.a<cut.b&&cut.a<other.cut.b);
    if(overlap<0)rows.push(row);
    else if(rows[overlap].cut.listenOnly&&!cut.listenOnly)rows[overlap]=row;
  }
  check();
  if(signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
  const grouped:Row[]=[];
  for(const row of rows.sort((a,b)=>a.cut.a-b.cut.a)){
    const last=grouped.at(-1),c=row.cut;
    if(last?.cut.listenOnly&&c.listenOnly&&last.cut.cueOrigin===c.cueOrigin&&last.cut.path===c.path&&
      last.cut.phrase===c.phrase&&Math.abs(last.cut.b-c.a)<.001){
      const audio=(part:Filler)=>{
        const clip=p.clips.find(v=>v.id===part.clip)!;
        return originalParts(clip.plan!,[[part.start,part.end]],clip.speeds);
      };
      const joinedAudio=[...(last.cut.joinedAudio??audio(last.cut)),...audio(c)];
      last.cut={...last.cut,b:c.b,joinedAudio};
    }else grouped.push(row);
  }
  result.setState({rows:grouped,baseline,unified:true});
  if(!rows.length)progress(t("没有待处理候选"));
  return {rows:grouped,baseline};
}
