import type {SemanticAnchor,SemanticInput} from "@roughcut/core";
import {originalParts,speedParts,toOutput} from "@roughcut/core/pure";
import {cleanCandidate,quietEdge,resolveEdges,type Filler} from "./filler-cuts";
import {t} from "./interface-language";
import type {Project} from "./project";

export type Row={cut:Filler;safe:boolean;reason:string};
type Wave={peaks?:Float32Array;hop:number};
export function semanticInput(p:Project,sentences:Filler[]):SemanticInput[]{
  return sentences.map((c,id)=>{
    const group=p.clips.findIndex(clip=>clip.id===c.clip);
    return {id,group,start:c.a,end:c.b,text:c.sentence,words:c.words,dropped:false,targetGap:p.clips[group].plan!.params.targetGap};
  });
}

function overlaps(a:number,b:number,c:number,d:number){return a<d&&c<b;}
function protectedText(text:string){
  return /再强调|再说一遍|再重复|(?:非常|特别|十分|很){2}|第.+次.*第.+次|不是.+而是/.test(text);
}

export function assessEdits(p:Project,sentences:Filler[],edits:SemanticAnchor[],waves:Map<string,Wave>):Row[]{
  const rows:Row[]=[];
  // Resolve every explicit keep before considering any deletion, including legacy rows.
  const protectedWords=edits.flatMap(e=>{
    if(!("keep" in e))return [];
    const c=sentences[e.keep.id];
    if(!c||c.sentence!==e.keep.anchor)return [];
    return c.words?.slice(e.keep.span[0]-1,e.keep.span[1]).map(w=>({...w,clip:c.clip}))??[];
  });
  for(const edit of edits){
    const c=sentences[edit.id];
    if(!c)continue;
    const clip=p.clips.find(v=>v.id===c.clip)!,plan=clip.plan!;
    const keep=(why:string,cut=c)=>{
      rows.push({cut:{...cut,listenOnly:true},safe:false,reason:edit.reason+" · "+t(why)});
    };
    if("invalid" in edit||c.sentence!==edit.anchor){keep("原文或词序不匹配");continue;}
    const words=c.words;
    if(!words?.length){keep("未定位到唯一词界");continue;}
    if(c.restored||protectedText(c.sentence)){keep("保留强调或已恢复的原话");continue;}
    let start=c.start,end=c.end,phrase=c.phrase,leftSpace=c.leftSpace,rightSpace=c.rightSpace;
    let textOffset=0;
    const gap="gap" in edit;
    if("drop" in edit){
      const other=sentences[edit.keep.id];
      const [first,last]=edit.drop;
      if(!other?.words?.length||other.clip!==c.clip||other.sentence!==edit.keep.anchor||
        Math.abs(edit.id-edit.keep.id)>1||!other.words[edit.keep.span[0]-1]||!other.words[edit.keep.span[1]-1]||
        !words[first-1]||!words[last-1]||first>last){
        keep("未定位到唯一词界");continue;
      }
      start=words[first-1].start;end=words[last-1].end;
      leftSpace=start-(words[first-2]?.end??c.start-c.leftSpace);
      rightSpace=(words[last]?.start??c.end+c.rightSpace)-end;
      phrase=words.slice(first-1,last).map(w=>w.text).join("");
      textOffset=words.slice(0,first-1).map(w=>w.text).join("").length;
    }else if(gap){
      const prev=words[edit.gap-1],next=words[edit.gap];
      if(!prev||!next){keep("未定位到唯一词界");continue;}
      if(/[。！？!?…—]$/.test(prev.text)||/[？?]/.test(c.sentence)){keep("保留强调停顿");continue;}
      const interval=originalParts(plan,[[prev.end,next.start]],clip.speeds);
      if(interval.length!==1||interval[0].rate!==1||!plan.keepSegments.some(([a,b])=>a<=prev.end&&next.start<=b)){
        keep("跨剪辑接缝或变速区间");continue;
      }
      const {targetGap,padAfter,padBefore}=plan.params;
      const duration=next.start-prev.end,target=Math.max(targetGap,padAfter+padBefore);
      if(duration<=target+.001){keep("已达到目标停顿");continue;}
      leftSpace=Math.max(padAfter,Math.min(target/2,target-padBefore));
      rightSpace=target-leftSpace;
      start=prev.end+leftSpace;end=next.start-rightSpace;
      phrase=prev.text+" … "+next.text;
    }
    const parts=speedParts(plan.keepSegments,clip.speeds);
    const origin=originalParts(plan,[[start,end]],clip.speeds);
    if(!(end>start)||origin.length!==1||origin[0].rate!==1||
      !plan.keepSegments.some(([a,b])=>a<=start&&end<=b)){
      keep("跨剪辑接缝或变速区间");continue;
    }
    const offset=c.a-toOutput(parts,c.start);
    let cut:Filler={...c,start,end,phrase,textOffset,gap,leftSpace,rightSpace,continuous:true,
      a:offset+toOutput(parts,start),b:offset+toOutput(parts,end),left:origin[0].start,right:origin[0].end};
    const wave=waves.get(c.path);
    if(!wave?.peaks||!(wave.hop>0)){keep("切口需试听",cut);continue;}
    const {peaks,hop}=wave;
    if(!gap)cut=resolveEdges(cut,peaks,hop);
    const snapped=originalParts(plan,[[cut.start,cut.end]],clip.speeds);
    if(snapped.length!==1||snapped[0].rate!==1||Math.abs(snapped[0].start-cut.left)>.001||
      Math.abs(snapped[0].end-cut.right)>.001||!plan.keepSegments.some(([a,b])=>a<=cut.start&&cut.end<=b)){
      keep("跨剪辑接缝或变速区间");continue;
    }
    if(plan.cuts.some(v=>!v.enabled&&overlaps(...v.pause,cut.start,cut.end))){
      keep("已手动否决",cut);continue;
    }
    if(protectedWords.some(w=>w.clip===cut.clip&&overlaps(w.start,w.end,cut.start,cut.end))){
      keep("与保留词重叠",cut);continue;
    }
    let safe=cleanCandidate(cut,peaks,hop);
    if(gap){
      // A quiet start/end alone cannot rule out a missing word inside a gap.
      for(let f=Math.ceil(cut.left/hop);safe&&f*hop<cut.right;f++)safe=quietEdge(peaks,hop,f*hop);
      if(!safe){keep("间隔中可能有人声",cut);continue;}
    }
    if(rows.some(r=>r.safe&&r.cut.clip===cut.clip&&overlaps(r.cut.a,r.cut.b,cut.a,cut.b)))continue;
    rows.push({cut,safe,reason:edit.reason+(safe?"":" · "+t("切口需试听"))});
  }
  return rows;
}
