import type {LlmConfig} from "@roughcut/core";
import {captionCandidates,modelLayout} from "./caption-model";
import {identity,planLayout} from "./caption-layout";
import {emptyChanges,projectCues,sourceCues,type CaptionChanges} from "./project-captions";
import type {Clip} from "./project";

export type CaptionSummary={message:string;before:number;after:number;owner?:CaptionChanges};
type Config=LlmConfig|"codex"|null;

// Both commands stage a result against the same snapshot. The caller owns commit and undo.
export async function organizeTimeline(clips:readonly Clip[],changes:CaptionChanges|undefined,
    config:Config,signal:AbortSignal,ids?:string[]){
  const base=changes??emptyChanges;
  const raw=sourceCues(clips,base,true);
  const scope=ids&&clips.some(c=>!ids.includes(c.id))?new Set(ids):undefined;
  // A group spanning a selection edge belongs to both sides. Leave the entire group intact.
  const protectedKeys=new Set<string>();
  if(scope){
    const inScope=new Set(raw.filter(r=>r.source&&r.clipId&&scope.has(r.clipId)).map(identity));
    const groups=[...(base.layout??[]),...(base.modelLayout?.blocks.map(b=>b.keys)??[])];
    for(const keys of groups)if(keys.some(key=>!inScope.has(key)))keys.forEach(key=>protectedKeys.add(key));
  }
  const rows=scope?raw.map(row=>row.source&&row.clipId&&scope.has(row.clipId)&&!protectedKeys.has(identity(row))
    ?row:{...row,locked:true}):raw;
  const selected=new Set(rows.filter(r=>r.source&&!r.locked).map(identity));
  const untouched=(keys:string[])=>!!scope&&keys.every(key=>!selected.has(key));
  const outside=base.layout?.filter(untouched)??[];
  const result=(after:CaptionChanges,message:string)=>{
    const summary:CaptionSummary={message,before:raw.length,after:projectCues(clips,after).length,owner:after===base?changes:after};
    return {after,summary};
  };
  const {input,owners}=captionCandidates(rows);
  signal.throwIfAborted();
  let message="模型不可用，已使用本地整理";
  if(!input.units.length)message="没有可供 AI 合并的时间段";
  else if(config){
    const provider=config==="codex"?config:[config.baseUrl,config.model];
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(
      ["semantic-punctuation-v2",input,owners.map(i=>rows[i].source),provider])));
    signal.throwIfAborted();
    const fingerprint=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
    if(base.modelLayout?.fingerprint===fingerprint)return result(base,"已复用上次 AI 分组");
    const id=crypto.randomUUID();
    const cancel=()=>window.roughcut.cancelCaptionGroups(id);
    signal.addEventListener("abort",cancel,{once:true});
    try{
      const decision=await window.roughcut.captionGroups(id,input,config);
      signal.throwIfAborted();
      const layout=modelLayout(rows,decision,fingerprint);
      if(scope&&base.modelLayout)layout.blocks.push(...base.modelLayout.blocks.filter(b=>untouched(b.keys)));
      return result({...base,layout:outside.length?outside:undefined,modelLayout:layout},"AI 已按原时间戳整理");
    }catch{
      signal.throwIfAborted();
      message="AI 分组失败，已使用本地整理";
    }finally{signal.removeEventListener("abort",cancel);}
  }
  if(base.modelLayout)return result(base,"未取得新分组，保留上次结果");
  const layout=[...outside,...planLayout(rows)];
  return result(JSON.stringify(layout)===JSON.stringify(base.layout??[])?base:{...base,layout},message);
}
