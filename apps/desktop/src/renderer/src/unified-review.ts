import {originalParts,speedParts,toOutput,toSource} from "@roughcut/core/pure";
import {create} from "zustand";
import {project,type Project} from "./project";
import {llmConfigOf,useStore} from "./store";
import {cleanCandidate,sentenceCandidates,resolveEdges,type Filler} from "./filler-cuts";
import {t} from "./interface-language";
export type Row={cut:Filler;safe:boolean;reason:string};
export const signature=(p:Project)=>JSON.stringify([p.clips.map(c=>[c.id,c.plan,c.speeds]),p.backgrounds,p.captionChanges]);
export const result=create<{rows:Row[];baseline:string;unified:boolean;report?:{before:Project;rows:Row[];accepted:Filler[]}}>(()=>({rows:[],baseline:"",unified:false}));
type AudioResult=Awaited<ReturnType<typeof window.roughcut.fillerAudio>>;
const clean=(text:string)=>text.replace(/[\s\p{P}]/gu,"");
function groundedCut(p:Project,c:Filler,anchor:string,audio:AudioResult,windowStart:number):Filler{
  const fallback={...c,phrase:anchor,listenOnly:true};
  if(audio.timingSource!=="qwen")return fallback;
  const clip=p.clips.find(clip=>clip.id===c.clip)!,plan=clip.plan!;
  const parts=speedParts(plan.keepSegments,clip.speeds),base=toOutput(parts,c.start);
  const target=clean(anchor),matches:Filler[]=[];
  for(let i=0;target&&i<audio.words.length;i++){
    let phrase="";
    for(let j=i;j<audio.words.length;j++){
      const word=audio.words[j];phrase+=clean(word.text);
      if(!target.startsWith(phrase))break;
      if(phrase!==target)continue;
      const first=audio.words[i],a=windowStart+first.start,b=windowStart+word.end;
      if(b<=a||a<base-.10||b>base+c.b-c.a+.10)break;
      const start=toSource(parts,a),end=toSource(parts,b);
      if(!plan.keepSegments.some(([l,r])=>l<=start&&end<=r))break;
      const original=originalParts(plan,[[start,end]],clip.speeds);
      if(original.length!==1)break;
      matches.push({...c,start,end,a:c.a+a-base,b:c.a+b-base,phrase:anchor,
        left:original[0].start,right:original[0].end,continuous:original[0].rate===1,
        leftSpace:i?first.start-audio.words[i-1].end:0,
        rightSpace:j+1<audio.words.length?audio.words[j+1].start-word.end:0});
      break;
    }
  }
  return matches.length===1?matches[0]:fallback;
}
export async function reviewTogether(ids:string[],check:()=>void,progress:(s:string)=>void,analysis?:Map<string,import("@roughcut/core/pure").CutPlan>){
  const current=project.getState(),baseline=signature(current),model=llmConfigOf(useStore.getState().settings);
  if(!model)throw Error(t("请先连接审查模型"));
  const p={...current,clips:current.clips.map(c=>analysis?.has(c.id)?{...c,plan:analysis.get(c.id)}:c)};
  const sentences=sentenceCandidates(p,ids);
  const input=sentences.map((c,id)=>({id,start:c.a,end:c.b,text:c.sentence,dropped:false}));
  const edits=await window.roughcut.semanticAnchors(input,model);
  check();
  const waves=new Map<string,Awaited<ReturnType<typeof window.roughcut.trackOverview>>>();
  const cache=new Map<string,AudioResult>();
  const rows:Row[]=[];
  for(const [i,edit] of edits.entries()){
    check();progress(t("对齐删减候选")+" "+(i+1)+"/"+edits.length);
    const c=sentences[edit.id],clip=p.clips.find(clip=>clip.id===c.clip)!,plan=clip.plan!;
    const parts=speedParts(plan.keepSegments,clip.speeds);
    const base=toOutput(parts,c.start),duration=toOutput(parts);
    let from=Math.max(0,base-.65),to=Math.min(duration,base+c.b-c.a+.65);
    if(to-from>14.9){
      const hint=plan.transcript?.segments.flatMap(s=>s.words??[]).filter(w=>w.start>=c.start&&w.end<=c.end&&edit.anchor.startsWith(w.text))??[];
      if(hint.length===1){const near=toOutput(parts,hint[0].start);from=Math.max(from,near-2);to=Math.min(to,from+14.9);}
    }
    let cut:Filler={...c,phrase:edit.anchor,listenOnly:true};
    if(to>from&&to-from<=14.90001){
      const key=JSON.stringify([c.clip,from,to]);
      let audio=cache.get(key);
      if(!audio){
        const ranges=parts.flatMap(part=>{
          const l=Math.max(from,toOutput(parts,part.start)),r=Math.min(to,toOutput(parts,part.end));
          if(r<=l)return [];
          const start=part.start+(l-toOutput(parts,part.start))*part.rate;
          return originalParts(plan,[[start,Math.min(part.end,start+(r-l)*part.rate)]],clip.speeds);
        });
        try{audio=await window.roughcut.fillerAudio(c.path,ranges,true);cache.set(key,audio);}catch{/* Leave ungrounded edits available for original-audio audition. */}
      }
      if(audio)cut=groundedCut(p,c,edit.anchor,audio,from);
    }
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
