import {originalParts} from "@roughcut/core/pure";
import {create} from "zustand";
import {project,type Project} from "./project";
import {llmConfigOf,useStore} from "./store";
import {sentenceCandidates,type Filler} from "./filler-cuts";
import {t} from "./interface-language";
import {assessEdits,semanticInput,type Row} from "./semantic-candidates";
export type {Row} from "./semantic-candidates";
export const signature=(p:Project)=>JSON.stringify([p.clips.map(c=>[c.id,c.plan,c.speeds]),p.backgrounds,p.recordingLinks,p.captionChanges]);
export const result=create<{rows:Row[];baseline:string;report?:{ids:string[];before:Project;rows:Row[];accepted:Filler[];undone?:boolean;source?:Project;completed?:string}}>(()=>({rows:[],baseline:""}));
export async function reviewTogether(ids:string[],check:()=>void,progress:(s:string)=>void,analysis?:Map<string,import("@roughcut/core/pure").CutPlan>){
  const current=project.getState(),baseline=signature(current),model=llmConfigOf(useStore.getState().settings);
  if(!model)throw Error(t("请先连接审查模型"));
  const p={...current,clips:current.clips.map(c=>analysis?.has(c.id)?{...c,plan:analysis.get(c.id)}:c)};
  const sentences=sentenceCandidates(p,ids);
  const input=semanticInput(p,sentences);
  const edits=await window.roughcut.semanticAnchors(input,model).catch((error:unknown)=>{
    const message=String(error).replace(/^Error: Error invoking remote method 'speech:anchors': /,"").replace(/^Error: /,"");
    throw t("语义审查未完成，已保留原剪辑")+" · "+message;
  });
  check();
  const waves=new Map<string,Awaited<ReturnType<typeof window.roughcut.trackOverview>>>();
  for(const [i,edit] of edits.entries()){
    check();progress(t("对齐删减候选")+" "+(i+1)+"/"+edits.length);
    const c=sentences[edit.id];
    if(c&&c.words?.length&&!waves.has(c.path))waves.set(c.path,await window.roughcut.trackOverview(c.path,"wave"));
  }
  const rows=assessEdits(p,sentences,edits,waves);
  check();
  if(project.getState().selected!==current.selected||signature(project.getState())!==baseline)throw Error("工程已变化，请重新检查");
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
  result.setState({rows:grouped,baseline});
  if(!rows.length)progress(t("没有待处理候选"));
  return {rows:grouped,baseline};
}
