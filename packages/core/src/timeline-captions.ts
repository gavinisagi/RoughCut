import {captionText} from "./caption-text.js";
import type {CutPlan,SpeechSegment} from "./types.js";

export interface TimelineCue {
  id:number; start:number; end:number; outputStart:number; outputEnd:number;
  text:string; key:string; partial:boolean;
}
export function mergeBoundary(row:SpeechSegment,prefix:string):number|undefined {
  const full=captionText(row);
  if (!prefix || !full.startsWith(prefix))return;
  if (full===prefix)return row.end;
  let text="";
  for(const word of row.words??[]){
    text+=word.text;
    if(text===prefix)return word.end;
  }
}
export function timelineCues(plan:CutPlan):TimelineCue[] {
  const transcript=plan.transcript;
  if(!transcript)return [];
  const result:TimelineCue[]=[];
  let elapsed=0;
  for(const [a,b] of plan.keepSegments){
    const visible:TimelineCue[]=[];
    for(const row of transcript.segments){
      const start=Math.max(a,row.start),end=Math.min(b,row.end);
      if(row.dropped||row.timingUnavailable||end<=start)continue;
      let text=captionText(row);
      const partial=start>row.start||end<row.end;
      const aligned=row.words?.length && row.words.map(w=>w.text).join("").trim()===row.text?.trim();
      if(partial && aligned){
        const words=row.words!.filter(w=>{const mid=(w.start+w.end)/2;return mid>=start&&mid<end;});
        text=words.map(w=>captionText(row,[w.start,w.end])).join("");
      }
      if(!text.trim())continue;
      visible.push({id:row.id,start,end,outputStart:elapsed+start-a,outputEnd:elapsed+end-a,text,key:"",partial:partial&&!aligned});
    }
    for(const merge of transcript.boundaries??[]){
      if(!merge.accepted)continue;
      const i=visible.findIndex(c=>c.id===merge.previous),left=visible[i],right=visible[i+1];
      if(!left||right?.id!==merge.next||!right.text.startsWith(merge.prefix))continue;
      const row=transcript.segments.find(r=>r.id===right.id)!;
      const split=mergeBoundary(row,merge.prefix)??merge.at;
      if(split===undefined||split<=right.start||split>right.end)continue;
      left.text+=merge.prefix;left.end=split;left.outputEnd=elapsed+split-a;
      right.text=right.text.slice(merge.prefix.length);right.start=split;right.outputStart=left.outputEnd;
      if(!right.text)visible.splice(i+1,1);
    }
    for(const cue of visible){
      cue.key=[cue.id,cue.start,cue.end].join("/");
      cue.text=transcript.cueEdits?.[cue.key]??cue.text;
      result.push(cue);
    }
    elapsed+=b-a;
  }
  return result;
}
