import type {SpeechSegment} from "@roughcut/core/pure";

type Reply=Awaited<ReturnType<Window["roughcut"]["proofread"]>>;

// Clip-local IDs and clocks may repeat. Give the request a dense timeline and
// only map a boundary back if its two anchors belong to the same clip.
export async function proofreadClips(groups:Map<string,SpeechSegment[]>,send:(rows:SpeechSegment[])=>Promise<Reply>){
  const owners:{clip:string;local:number}[]=[];
  const input:SpeechSegment[]=[];
  const results=new Map<string,Reply>();
  let offset=0;
  for(const [clip,rows] of groups){
    results.set(clip,{fixes:{},boundaries:[]});
    for(const row of rows){
      const id=owners.push({clip,local:row.id});
      input.push({id,start:offset+row.start,end:offset+row.end,text:row.text,dropped:false,timingUnavailable:row.timingUnavailable});
    }
    offset+=rows.reduce((v,r)=>Math.max(v,r.end),0)+2;
  }
  if(!input.length)return results;
  const {fixes,boundaries}=await send(input);
  for(const [key,items] of Object.entries(fixes)){
    const owner=owners[Number(key)-1];
    if(!owner)throw Error("校对结果不完整");
    results.get(owner.clip)!.fixes[owner.local]=items;
  }
  for(const item of boundaries){
    const a=owners[item.previous-1],b=owners[item.next-1];
    if(a&&b&&a.clip===b.clip)results.get(a.clip)!.boundaries.push({...item,previous:a.local,next:b.local});
  }
  return results;
}
