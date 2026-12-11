import {originalParts,speedParts,type SpeechSegment} from "@roughcut/core/pure";
import type {Clip} from "./project";

export function speechSpans(clips:Clip[]){
  let time=0;
  return clips.flatMap(clip=>{
    const plan=clip.plan;
    if(!plan)throw Error("片段未就绪");
    return speedParts(plan.keepSegments,clip.speeds).flatMap(part=>{
      let stage=part.start;
      return originalParts(plan,[[part.start,part.end]]).map(source=>{
        const from=time,local=stage;
        stage+=source.end-source.start;
        time+=(source.end-source.start)/part.rate;
        return {...source,rate:part.rate,silent:plan.input.audio===null,path:plan.confirmedStage?.original??plan.input.path,clip:clip.id,from,to:time,local};
      });
    });
  });
}

export function distributeRows(spans:ReturnType<typeof speechSpans>,rows:SpeechSegment[]){
  const result=new Map<string,SpeechSegment[]>();
  for(const row of rows){
    const hits=spans.filter(p=>p.from<row.end&&p.to>row.start);
    const anchor=hits.reduce<typeof hits[number]|undefined>((best,p)=>
      !best||Math.min(p.to,row.end)-Math.max(p.from,row.start)>Math.min(best.to,row.end)-Math.max(best.from,row.start)?p:best,undefined);
    for(const p of hits){
      const map=(t:number)=>p.local+(Math.min(p.to,Math.max(p.from,t))-p.from)*p.rate;
      const words=row.words?.filter(w=>{const mid=(w.start+w.end)/2;return mid>=p.from&&mid<p.to;})
        .map(w=>({...w,start:map(w.start),end:map(w.end)}));
      const timed=row.words?.length&&row.words.map(w=>w.text).join("").trim()===row.text?.trim();
      if(hits.length>1&&(timed?!words?.length:p!==anchor))continue;
      const list=result.get(p.clip)??[];
      const text=hits.length===1||!timed?row.text:words!.map(w=>w.text).join("");
      list.push({...row,id:list.length+1,start:map(row.start),end:map(row.end),text,words});
      result.set(p.clip,list);
    }
  }
  return result;
}
