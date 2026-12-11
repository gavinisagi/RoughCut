import {addManualCut,clipDuration,clipEnd,toSource,originalParts,speedParts,timelineCues,toOutput} from "@roughcut/core/pure";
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
export type Filler=ReturnType<typeof fillerCandidates>[number] & {listenOnly?:boolean;timingSource?:string;alignedWords?:Word[]};
export function quietEdge(peaks:ArrayLike<number>,hop:number,time:number){
  const frame=Math.round(time/hop);
  if(frame<1 || (frame+2)*2>peaks.length)return false;
  for(let i=frame-1;i<=frame+1;i++)if(Math.max(Math.abs(peaks[i*2]),Math.abs(peaks[i*2+1]))>.025)return false;
  return true;
}
export function cleanCandidate(c:Filler,peaks:ArrayLike<number>,hop:number){
  return !c.listenOnly && c.continuous && c.leftSpace>=.03 && c.rightSpace>=.03 && quietEdge(peaks,hop,c.left) && quietEdge(peaks,hop,c.right);
}
export function applyFillers(project:Project,selected:Filler[]):Project{
  let clips=project.clips,backgrounds=project.backgrounds;
  const captionChanges=project.captionChanges && {...project.captionChanges,notes:anchorNotes(clips,project.captionChanges.notes)};
  let boundary=Infinity;
  for(const c of [...selected].sort((x,y)=>y.a-x.a)){
    if(c.listenOnly)throw Error("Review window has no verified word boundaries");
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

type Word={text:string;start:number;end:number};
type Recognition={text:string;timingSource?:string;words?:Word[]};
type Recognize=(path:string,parts:ReturnType<typeof originalParts>)=>Promise<Recognition>;
const fillers=/然后的话|然后|这个|呃+|额+|嗯+/g;

// Local ASR runs on the retained audio, so its offsets are in output seconds.
export async function recallFillers(project:Project,timed:Filler[],recognize:Recognize,waves:Map<string,{peaks?:Float32Array;hop:number}>,ids?:string[],onAligned?:(clip:string,words:Word[])=>void){
  const extra:Filler[]=[];
  let base=0;
  for(const clip of project.clips){
    const plan=clip.plan;
    if(!plan)continue;
    const parts=speedParts(plan.keepSegments,clip.speeds);
    if(ids&&!ids.includes(clip.id)){base+=clipDuration(clip);continue;}
    const cues=timelineCues(plan);
    for(const [index,cue] of cues.entries()){
      const begin=toOutput(parts,cue.start),finish=toOutput(parts,cue.end);
      for(let pos=begin;pos<finish-.001;pos+=10){
        const stop=Math.min(pos+10,finish);
        const start=pos===begin?cue.start:toSource(parts,pos);
        const end=stop===finish?cue.end:toSource(parts,stop);
        const source=originalParts(plan,[[start,end]],clip.speeds);
        if(!source.length)continue;
        const path=plan.confirmedStage?.original??plan.input.path;
        const window:Filler={clip:clip.id,path,start,end,a:base+pos,b:base+stop,phrase:"",sentence:cue.text,
          context:cues.slice(Math.max(0,index-1),index+2).map(q=>q.text).join(" / "),
          left:source[0].start,right:source.at(-1)!.end,continuous:false,leftSpace:0,rightSpace:0,listenOnly:true};
        let asr:Recognition={text:""};
        try{asr=await recognize(path,source);}catch{/* Keep lexical hits as listening windows. */}
        if(asr.timingSource==="qwen"&&asr.words&&onAligned){
          const mapped=asr.words.flatMap(w=>{
            const a=toSource(parts,pos+w.start),b=Math.min(end,toSource(parts,pos+w.end));
            return b>a&&plan.keepSegments.some(([l,r])=>l<=a&&b<=r)?[{text:w.text,start:a,end:b}]:[];
          });
          onAligned(clip.id,mapped);
        }
        const words=asr.words??[],matched=new Map<string,number>();
        for(let i=0;i<words.length;i++){
          const phrase=/^(然后的话|然后|这个|呃+|额+|嗯+)/.exec(words.slice(i).map(w=>w.text).join(""))?.[0];
          if(!phrase)continue;
          let j=i,text=words[i].text;
          while(text.length<phrase.length&&j+1<words.length)text+=words[++j].text;
          if(text!==phrase)continue;
          const l=words[i].start,r=words[j].end;
          if(!(l>=0&&r>l&&pos+r<=stop+.001))continue;
          matched.set(phrase,(matched.get(phrase)??0)+1);
          const a=base+pos+l,b=base+pos+r;
          const prior=timed.find(c=>c.clip===clip.id&&c.phrase===phrase&&c.a<b&&c.b>a);
          if(prior&&asr.timingSource!=="qwen")continue;
          const s=toSource(parts,pos+l),e=Math.min(end,toSource(parts,pos+r)),orig=originalParts(plan,[[s,e]],clip.speeds);
          if(!orig.length)continue;
          const aligned={...window,phrase,start:s,end:e,a,b,left:orig[0].start,right:orig.at(-1)!.end,timingSource:asr.timingSource,
            continuous:orig.length===1&&orig[0].rate===1,listenOnly:false,
            leftSpace:l-(words[i-1]?.end??l),rightSpace:(words[j+1]?.start??r)-r};
          if(prior)Object.assign(prior,aligned);else extra.push(aligned);
          i=j;
        }
        const wave=waves.get(path);
        const saved=plan.transcript?.segments.find(s=>s.id===cue.id)?.words??[];
        const clocks=asr.timingSource==="qwen"?words:saved.length?saved.filter(w=>w.start>=start&&w.end<=end).map(w=>({
          start:toOutput(parts,w.start)-pos,end:toOutput(parts,w.end)-pos
        })):words;
        const probes:{l:number;r:number}[]=[];
        for(let i=1;i<clocks.length;i++){
          const l=clocks[i-1].end,r=clocks[i].start;
          if(r-l>=.12 && r-l<=2 && l>=0 && pos+r<=stop+.001)probes.push({l,r});
        }
        // Without word times, probe short voiced islands bracketed by quiet audio.
        if(!clocks.length && wave?.peaks){
          let elapsed=0,first=-1,last=-1;
          for(const span of source){
            for(let k=Math.ceil(span.start/wave.hop);k<span.end/wave.hop;k++){
              const time=elapsed+(k*wave.hop-span.start)/span.rate;
              const peak=Math.max(Math.abs(wave.peaks[2*k]),Math.abs(wave.peaks[2*k+1]));
              if(peak>.05){
                if(first<0)first=time;
                last=time;
              }else if(first>=0 && time-last>=.12){
                if(first>=.12 && last-first>=.10 && last-first<=.65)
                  probes.push({l:first-.04,r:last+.05});
                first=-1;
              }
            }
            elapsed+=(span.end-span.start)/span.rate;
          }
        }
        for(const {l,r} of probes){
          if(!wave?.peaks)continue;
          const s=toSource(parts,pos+l),e=Math.min(end,toSource(parts,pos+r));
          const orig=originalParts(plan,[[s,e]],clip.speeds);
          let voiced=0;
          for(const span of orig)for(let k=Math.ceil(span.start/wave.hop);k<span.end/wave.hop;k++){
            if(Math.max(Math.abs(wave.peaks[2*k]),Math.abs(wave.peaks[2*k+1]))>.05)voiced+=wave.hop/span.rate;
          }
          if(voiced<.07||!orig.length)continue;
          let phrase="句内疑似发声";
          try{phrase=(await recognize(path,orig)).text.trim()||phrase;}catch{}
          if(!clocks.length && !/呃|嗯|额/.test(phrase) && !(cue.text.match(fillers)&& (phrase==="句内疑似发声" || !cue.text.includes(phrase))))continue;
          extra.push({...window,phrase,start:s,end:e,a:base+pos+l,b:base+pos+r,left:orig[0].start,right:orig.at(-1)!.end});
        }
        const written=cue.text.match(fillers)??[],heard=asr.text.match(fillers)??[];
        for(const phrase of new Set([...written,...heard])){
          const existing=timed.filter(c=>c.clip===clip.id&&c.phrase===phrase&&c.a<window.b&&c.b>window.a).length;
          if(Math.max(existing,matched.get(phrase)??0)<Math.max(written.filter(v=>v===phrase).length,heard.filter(v=>v===phrase).length))
            extra.push({...window,phrase});
        }
      }
    }
    base+=clipDuration(clip);
  }
  return extra;
}

export function sentenceCandidates(project:Project,ids:string[]):Filler[]{
  let offset=0;
  return project.clips.flatMap(clip=>{
    const base=offset,plan=clip.plan;
    offset+=clipDuration(clip);
    if(!plan||!ids.includes(clip.id))return [];
    const parts=speedParts(plan.keepSegments,clip.speeds),cues=timelineCues(plan);
    return cues.flatMap((cue,i)=>{
      const original=originalParts(plan,[[cue.start,cue.end]],clip.speeds);
      if(!original.length)return [];
      return [{clip:clip.id,start:cue.start,end:cue.end,a:base+toOutput(parts,cue.start),b:base+toOutput(parts,cue.end),
        phrase:cue.text,sentence:cue.text,context:cues.slice(Math.max(0,i-2),i+3).map(c=>c.text).join(" / "),
        path:plan.confirmedStage?.original??plan.input.path,left:original[0].start,right:original.at(-1)!.end,
        continuous:original.length===1&&original[0].rate===1&&plan.keepSegments.some(([a,b])=>a<=cue.start&&b>=cue.end),
        leftSpace:cue.start-(cues[i-1]?.end??cue.start),rightSpace:(cues[i+1]?.start??cue.end)-cue.end}];
    });
  });
}

export function resolveEdges(c:Filler,peaks:ArrayLike<number>,hop:number):Filler{
  if(!c.continuous||c.listenOnly||!(hop>0))return c;
  function shift(time:number,space:number,direction:number){
    for(let d=0;d<=Math.min(.08,space/2);d+=hop)
      if(quietEdge(peaks,hop,time+direction*d))return direction*d;
    return 0;
  }
  const l=shift(c.left,c.leftSpace,-1),r=shift(c.right,c.rightSpace,1);
  return {...c,left:c.left+l,start:c.start+l,a:c.a+l,right:c.right+r,end:c.end+r,b:c.b+r};
}

export function locateAnchor(project:Project,c:Filler,anchor:string):Filler{
  if(anchor===c.phrase)return c;
  const uncertain={...c,phrase:anchor,listenOnly:true};
  const clip=project.clips.find(clip=>clip.id===c.clip),plan=clip?.plan;
  if(!plan||c.sentence!==c.phrase||!c.sentence.includes(anchor)||!anchor.trim())return uncertain;
  const words=c.alignedWords?.length?c.alignedWords:plan.transcript?.segments.flatMap(row=>row.words??[]).filter(w=>w.start>=c.start&&w.end<=c.end)??[];
  const matches:Filler[]=[];
  for(let i=0;i<words.length;i++){
    let text="";
    for(let j=i;j<words.length;j++){
      text+=words[j].text;
      if(!anchor.startsWith(text))break;
      if(text!==anchor)continue;
      const start=words[i].start,end=words[j].end,parts=speedParts(plan.keepSegments,clip.speeds);
      const original=originalParts(plan,[[start,end]],clip.speeds);
      if(original.length!==1)break;
      const offset=c.a-toOutput(parts,c.start);
      matches.push({...c,phrase:anchor,start,end,a:offset+toOutput(parts,start),b:offset+toOutput(parts,end),
        left:original[0].start,right:original[0].end,leftSpace:i?start-words[i-1].end:c.leftSpace,
        rightSpace:j+1<words.length?words[j+1].start-end:c.rightSpace});
      break;
    }
  }
  return matches.length===1?matches[0]:uncertain;
}
