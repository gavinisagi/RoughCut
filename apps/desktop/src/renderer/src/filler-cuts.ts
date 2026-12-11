import {addManualCut,clipDuration,clipEnd,originalParts,speedParts,timelineCues,toOutput} from "@roughcut/core/pure";
import type {Project} from "./project";
import {linkRecording} from "./recording-links";
import {validateTrack} from "./background-track";
import {anchorNotes} from "./project-captions";

export function fillerCandidates(project:Project){
  let offset=0;
  return project.clips.flatMap(clip=>{
    const base=offset;
    offset+=clipDuration(clip);
    const plan=clip.plan;
    if(!plan?.transcript)return [];
    const parts=speedParts(plan.keepSegments,clip.speeds);
    const cues=timelineCues(plan);
    return cues.flatMap((cue,index)=>{
      const words=plan.transcript!.segments.find(s=>s.id===cue.id)?.words??[];
      const visible=words.filter(w=>w.start>=cue.start && w.end<=cue.end);
      const results=[];
      for(let i=0;i<visible.length;i++){
        const first=visible[i];
        const phrase=/^(然后的话|然后|这个|呃|额|嗯)/.exec(visible.slice(i).map(w=>w.text).join(""))?.[0];
        if(!phrase)continue;
        let j=i,text=first.text;
        while(text.length<phrase.length && j+1<visible.length)text+=visible[++j].text;
        if(text!==phrase)continue;
        const last=visible[j],original=originalParts(plan,[[first.start,last.end]],clip.speeds);
        if(!original.length)continue;
        results.push({clip:clip.id,phrase,start:first.start,end:last.end,a:base+toOutput(parts,first.start),b:base+toOutput(parts,last.end),
          context:cues.slice(Math.max(0,index-1),index+2).map(c=>c.text).join(" / "),sentence:cue.text,
          path:plan.confirmedStage?.original??plan.input.path,left:original[0].start,right:original.at(-1)!.end,
          continuous:original.length===1 && original[0].rate===1,
          leftSpace:first.start-(visible[i-1]?.end??cues[index-1]?.end??first.start),
          rightSpace:(visible[j+1]?.start??cues[index+1]?.start??last.end)-last.end});
        i=j;
      }
      return results;
    });
  });
}
export type Filler=ReturnType<typeof fillerCandidates>[number];
export function quietEdge(peaks:ArrayLike<number>,hop:number,time:number){
  const frame=Math.round(time/hop);
  if(frame<1 || (frame+2)*2>peaks.length)return false;
  for(let i=frame-1;i<=frame+1;i++)if(Math.max(Math.abs(peaks[i*2]),Math.abs(peaks[i*2+1]))>.025)return false;
  return true;
}
export function cleanCandidate(c:Filler,peaks:ArrayLike<number>,hop:number){
  return c.continuous && c.leftSpace>=.03 && c.rightSpace>=.03 && quietEdge(peaks,hop,c.left) && quietEdge(peaks,hop,c.right);
}
export function applyFillers(project:Project,selected:Filler[]):Project{
  let clips=project.clips,backgrounds=project.backgrounds;
  const captionChanges=project.captionChanges && {...project.captionChanges,notes:anchorNotes(clips,project.captionChanges.notes)};
  let boundary=Infinity;
  for(const c of [...selected].sort((x,y)=>y.a-x.a)){
    if(c.b>boundary || c.a>=c.b)throw Error("Overlapping or invalid edit");
    boundary=c.a;
    const delta=c.b-c.a;
    clips=clips.map(clip=>clip.id===c.clip && clip.plan?{...clip,plan:addManualCut(clip.plan,c.start,c.end),history:undefined}:clip);
    backgrounds=backgrounds.flatMap(block=>{
      const end=clipEnd(block);
      if(end<=c.a)return [block];
      if(block.start>=c.b)return [{...block,start:block.start-delta}];
      const left=block.start<c.a?[{...block,visibleDuration:c.a-block.start}]:[];
      const right=end>c.b?[{...block,id:left.length?crypto.randomUUID():block.id,start:c.a,
        offset:(block.offset??0)+c.b-block.start,visibleDuration:end-c.b}]:[];
      return [...left,...right];
    });
  }
  validateTrack(backgrounds);
  backgrounds=backgrounds.map(b=>b.recordingId?{...b,recordingId:b.id}:b);
  return {...project,clips,backgrounds,captionChanges,recordingLinks:backgrounds.filter(b=>b.recordingId).map(b=>linkRecording(b,clips))};
}

export function auditionParts(project:Project,c:Filler,after:boolean){
  const clip=project.clips.find(v=>v.id===c.clip)!;
  const plan=clip.plan!;
  const spans=originalParts(plan,plan.keepSegments,clip.speeds);
  const local=toOutput(speedParts(plan.keepSegments,clip.speeds),c.start);
  const finish=local+c.b-c.a;
  let time=0;
  return spans.flatMap(p=>{
    const base=time;
    time+=(p.end-p.start)/p.rate;
    const windows=after?[[local-1.2,local],[finish,finish+1.2]]:[[local-1.2,finish+1.2]];
    return windows.flatMap(([a,b])=>{
      const left=Math.max(base,a),right=Math.min(time,b);
      return right>left?[{start:p.start+(left-base)*p.rate,end:p.start+(right-base)*p.rate,rate:p.rate}]:[];
    });
  });
}

// Only probe gaps inside one uninterrupted retained interval.
export function voicedGaps(project:Project,waves:Map<string,{peaks?:Float32Array;hop:number}>){
  const gaps:Filler[]=[];
  let base=0;
  for(const clip of project.clips){
    const plan=clip.plan;
    if(!plan)continue;
    const cues=timelineCues(plan),path=plan.confirmedStage?.original??plan.input.path,wave=waves.get(path);
    const parts=speedParts(plan.keepSegments,clip.speeds);
    for(let i=1;i<cues.length;i++){
      const prev=cues[i-1],next=cues[i],start=prev.end,end=next.start;
      if(!wave?.peaks||end-start<.22||end-start>2||!plan.keepSegments.some(([a,b])=>a<=start&&end<=b))continue;
      const source=originalParts(plan,[[start,end]],clip.speeds);
      if(source.length!==1)continue;
      const left=source[0].start,right=source[0].end;
      let voiced=0;
      for(let k=Math.ceil(left/wave.hop);k<right/wave.hop;k++)
        if(Math.max(Math.abs(wave.peaks[2*k]),Math.abs(wave.peaks[2*k+1]))>.05)voiced++;
      if(voiced*wave.hop<.08)continue;
      gaps.push({clip:clip.id,path,start,end,a:base+toOutput(parts,start),b:base+toOutput(parts,end),left,right,
        continuous:false,leftSpace:0,rightSpace:0,phrase:"未辨明发声",sentence:"",context:prev.text+" / "+next.text});
    }
    base+=clipDuration(clip);
  }
  return gaps;
}
