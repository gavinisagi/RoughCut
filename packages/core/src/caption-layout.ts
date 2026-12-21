import type {EditorCue} from "./project-captions.js";

// Only store which source cues were organized together, never a second transcript.
export type CaptionLayout = string[][];
export type Fragment = {text:string; start:number; end:number};
const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
const count=(text:string)=>Array.from(segmenter.segment(text.replace(/\s/gu,""))).length;
const terminal=/[。！？!?…；;.]([”’」』"')）]*)$/u;
const dangling=/(?:的|和|与|在|把|给|从|对|或者|以及|一些|第[一二三四五六七八九十]|一个|这个|因为|所以|但是|然后|\b(?:a|the|of|to|and|with|for))$/iu;
const independent=/^(?:好的|好|明白了|谢谢|没错|可以|是的|再见|知道了|OK|Yes|No)$/i;
const properPair=(a:string,b:string)=>/\b[A-Z][A-Za-z0-9]*$/.test(a)&&/^[A-Z][A-Za-z0-9]*\b/.test(b);
const maxChars=28,maxRate=10,maxGap=.30;
const fits=(n:number,duration:number)=>n<=maxChars&&n<=duration*maxRate+1e-7;
export function join(a:string,b:string){
  const space=/[\p{Script=Latin}\d]$/u.test(a)&&/^[\p{Letter}\d]/u.test(b) ||
    /\p{Script=Han}$/u.test(a)&&/^\p{Script=Latin}/u.test(b);
  return a+(space?" ":"")+b;
}
function boundary(a:Fragment,b:Fragment){
  const x=a.text.trim(),y=b.text.trim();
  return b.start<a.end-1e-7||b.start-a.end>maxGap+1e-7||terminal.test(x)||
    independent.test(x)||independent.test(y)||
    (/[了吗吧呢]$/.test(x)&&/^(?:我|你|他|她|它|今[天晚]|明天|这|那|下[一面])/.test(y))||
    (!dangling.test(x)&&count(x)>=6&&/^(然后|接下来|那么|另外|最后|下面|但是|首先)/.test(y));
}
export function identity(row:EditorCue){
  const s=row.source!;
  return JSON.stringify([s.clip,s.id,s.start,s.end]);
}
function eligible(row:EditorCue){
  return row.source&&!row.locked&&!row.needsReview&&row.text.trim()&&row.end>row.start;
}

// Shortest path over real cue / phrase boundaries. A single over-budget input
// can survive for review; a new over-budget combination cannot be created.
function partition(rows:EditorCue[]){
  const atoms=rows.flatMap((row,index)=>(row.fragments??[row]).map(f=>({...f,index,size:count(f.text)})));
  const breaks=atoms.map((a,i)=>i===0||boundary(atoms[i-1],a));
  const costs=new Array<number>(atoms.length+1).fill(Infinity);
  const next:number[]=[];
  costs[atoms.length]=0;
  for(let i=atoms.length-1;i>=0;i--){
    let n=0;
    for(let j=i;j<atoms.length;j++){
      const left=atoms[j],right=atoms[j+1];
      if(j>i&&breaks[j])break;
      n+=left.size;
      const ok=fits(n,left.end-atoms[i].start);
      const original=(i===0||atoms[i-1].index!==left.index)&&atoms[i].index===left.index&&right?.index!==left.index;
      if(n>maxChars&&left.index!==atoms[i].index)break;
      if(!ok&&j>i&&!original)continue;
      let cost=ok?10+Math.max(0,5-n)*2+Math.max(0,n-21)*.65:100;
      if(right&&!breaks[j+1]){
        const end=left.text.trimEnd(),start=right.text.trimStart();
        if(properPair(end,start))cost+=35;
        if(dangling.test(end))cost+=7;
        if(/[，、,:：]$/.test(end))cost-=4;
        if(left.index===right.index)cost+=3;
      }
      if(cost+costs[j+1]<costs[i]){
        costs[i]=cost+costs[j+1]; next[i]=j+1;
      }
    }
  }
  const blocks:{input:EditorCue[];output:Fragment[]}[]=[];
  let output:Fragment[]=[],first=0;
  for(let i=0;i<atoms.length;i=next[i]){
    const end=next[i],last=atoms[end-1];
    let text=atoms[i].text;
    for(let j=i+1;j<end;j++)
      text=atoms[j].index===atoms[j-1].index?text+atoms[j].text:join(text.trimEnd(),atoms[j].text.trimStart());
    output.push({start:atoms[i].start,end:last.end,text:text.trim()});
    // A word-timed split shares an input with its sibling. Keep both in one
    // edit unit so deleting one never brings the original full sentence back.
    if(last.index!==atoms[end]?.index){
      const input=rows.slice(first,last.index+1);
      // Splitting cannot fix speech that is too fast throughout. Avoid
      // replacing one review item with a collection of unreadable fragments.
      if(output.length>1&&output.some(c=>!fits(count(c.text),c.end-c.start))){
        for(const row of input)blocks.push({input:[row],output:[row]});
      }else blocks.push({input,output});
      output=[]; first=last.index+1;
    }
  }
  return blocks;
}

export function planLayout(rows:EditorCue[]):CaptionLayout{
  const layout:CaptionLayout=[];
  for(let i=0;i<rows.length;){
    if(!eligible(rows[i])){i++;continue;}
    const start=i++;
    while(i<rows.length&&eligible(rows[i])&&!boundary(rows[i-1],rows[i]))i++;
    for(const {input} of partition(rows.slice(start,i)))layout.push(input.map(identity));
  }
  return layout;
}

export function applyLayout(rows:EditorCue[],layout:CaptionLayout){
  const groups=new Map(layout.map(group=>[group[0],group]));
  const result:EditorCue[]=[];
  for(let i=0;i<rows.length;){
    const row=rows[i];
    const group=eligible(row)&&groups.get(identity(row));
    if(!group||!group.every((id,j)=>rows[i+j]&&eligible(rows[i+j])&&identity(rows[i+j])===id)){
      result.push(row);i++;continue;
    }
    for(const {input,output} of partition(rows.slice(i,i+group.length))){
      const sources=input.map(r=>r.source!);
      for(const [j,cue] of output.entries()){
        const overBudget=!fits(count(cue.text),cue.end-cue.start);
        if(input.length===1&&output.length===1)result.push({...input[0],overBudget});
        else result.push({...cue,overBudget,sources,groupKey:input[0].key,key:input[0].key+"@"+j});
      }
    }
    i+=group.length;
  }
  const content=(cues:EditorCue[])=>cues.map(c=>c.text).join("").replace(/\s/gu,"");
  return content(rows)===content(result)?result:rows;
}
