import type {CaptionDecision,CaptionInput} from "./caption-groups.js";
import type {EditorCue} from "./project-captions.js";
import {identity,join} from "./caption-layout.js";

const graphemes=new Intl.Segmenter(undefined,{granularity:"grapheme"});
export function equivalentLength(text:string){
  let n=0;
  for(const {segment} of graphemes.segment(text))
    n+=/\s/u.test(segment)?.25:/[\p{Script=Latin}\p{Number}\p{Punctuation}]/u.test(segment)?.5:1;
  return n;
}

// Persist source references, relative boundaries and mark insertions. A block ends
// where an output boundary coincides with an input boundary.
type Block=CaptionDecision & {keys:string[];version?:2};
export type ModelLayout={fingerprint:string;blocks:Block[]};
export function validModelLayout(value:ModelLayout){
  const ids=(a:number[])=>Array.isArray(a)&&a.every((n,i)=>Number.isSafeInteger(n)&&n>(a[i-1]??0));
  return !!value&&typeof value.fingerprint==="string"&&Array.isArray(value.blocks)&&
    value.blocks.every(b=>b&&Array.isArray(b.keys)&&b.keys.length>0&&b.keys.every(k=>typeof k==="string")&&
      ids(b.ends)&&b.ends.length>0&&ids(b.glue)&&(b.version===undefined||b.version===2)&&
      (b.marks===undefined||(Array.isArray(b.marks)&&b.marks.every(m=>m&&Number.isSafeInteger(m.id)&&
        m.id>0&&m.id<=b.ends.at(-1)!&&Number.isSafeInteger(m.at)&&m.at>0&&
        typeof m.mark==="string"&&/^[，。？！、；：]$/u.test(m.mark)))));
}

function fragments(row:EditorCue,legacy=false){
  // Replay projects saved before reliable phrase times were used for short rows.
  return row.fragments&&(!legacy||equivalentLength(row.text)>30)?row.fragments:[row];
}
function eligible(row:EditorCue){
  return row.whisper&&row.source&&!row.locked&&!row.needsReview&&row.text.trim()&&row.end>row.start;
}
function barrier(gap:number){
  return gap>1.5+1e-7||gap < -1e-7;
}
export function captionCandidates(rows:EditorCue[]){
  const input:CaptionInput={units:[],required:[]};
  const owners:number[]=[];
  let end=0;
  rows.forEach((row,index)=>{
    if(!eligible(row))return;
    fragments(row).forEach((part,j)=>{
      const gap=part.start-end;
      if(owners.length&&(owners.at(-1)!<index-1||barrier(gap)))input.required.push(owners.length);
      input.units.push([part.text,owners.length?Math.round(gap*1000):0,Math.round((part.end-part.start)*1000),j?"w":"s"]);
      owners.push(index);
      end=part.end;
    });
  });
  if(owners.length)input.required.push(owners.length);
  return {input,owners};
}

export function modelLayout(rows:EditorCue[],decision:CaptionDecision,fingerprint:string):ModelLayout{
  const {owners,input}=captionCandidates(rows);
  const blocks:Block[]=[];
  let start=0;
  let ends:number[]=[];
  for(const id of decision.ends){
    if(!Number.isInteger(id)||id<=start+(ends.at(-1)??0)||id>owners.length)throw Error("Invalid caption boundary");
    ends.push(id-start);
    if(owners[id-1]===owners[id])continue;
    const keys=rows.slice(owners[start],owners[id-1]+1).map(identity);
    const marks=decision.marks?.filter(m=>m.id>start&&m.id<=id).map(m=>({...m,id:m.id-start}));
    blocks.push({keys,ends,version:2,marks,glue:decision.glue.filter(k=>k>start&&k<id).map(k=>k-start)});
    start=id;
    ends=[];
  }
  if(start!==owners.length||input.required.some(k=>!decision.ends.includes(k)))throw Error("Incomplete caption layout");
  return {fingerprint,blocks};
}

function projectBlock(rows:EditorCue[],block:Block):EditorCue[]|undefined{
  const atoms=rows.flatMap((row,i)=>fragments(row,block.version!==2).map(f=>({...f,i})));
  if(block.ends.at(-1)!==atoms.length)return;
  const clean=(text:string)=>text.replace(/\s/gu,"");
  if(clean(atoms.map(a=>a.text).join(""))!==clean(rows.map(r=>r.text).join("")))return;
  // The model supplies no replacement text. Check the original sequence before insertion.
  const lengths=atoms.map(a=>a.text.length);
  for(const {id,at,mark} of [...(block.marks??[])].sort((a,b)=>b.at-a.at)){
    const atom=atoms[id-1];
    if(!atom||at>lengths[id-1]||!Number.isSafeInteger(at)||at<1||!/^[，。？！、；：]$/u.test(mark))return;
    atom.text=atom.text.slice(0,at)+mark+atom.text.slice(at);
  }
  const sources=rows.map(r=>r.source!);
  let start=0;
  const result:EditorCue[]=[];
  for(const [index,end] of block.ends.entries()){
    let text=atoms[start].text;
    for(let k=start+1;k<end;k++){
      const before=atoms[k-1],next=atoms[k];
      if(barrier(next.start-before.end))return;
      text=before.i===next.i||block.glue.includes(k)?text+next.text:join(text.trimEnd(),next.text.trimStart());
    }
    const a=atoms[start].start,b=atoms[end-1].end;
    const length=equivalentLength(text);
    const overBudget=length>45||length>(b-a)*10+1e-7;
    if(rows.length===1&&block.ends.length===1)result.push({...rows[0],text,overBudget});
    else result.push({key:rows[0].key+"@"+index,groupKey:rows[0].key,sources,
      start:a,end:b,text:text.trim(),overBudget});
    start=end;
  }
  const content=clean(result.map(r=>r.text).join(""));
  return content===clean(atoms.map(a=>a.text).join(""))?result:undefined;
}

export function applyModelLayout(rows:EditorCue[],layout:ModelLayout){
  const byFirst=new Map(layout.blocks.map(b=>[b.keys[0],b]));
  const output:EditorCue[]=[];
  for(let i=0;i<rows.length;){
    const row=rows[i];
    const block=eligible(row)&&byFirst.get(identity(row));
    if(block&&block.keys.every((key,j)=>rows[i+j]&&eligible(rows[i+j])&&identity(rows[i+j])===key)){
      const rendered=projectBlock(rows.slice(i,i+block.keys.length),block);
      if(rendered){output.push(...rendered);i+=block.keys.length;continue;}
    }
    output.push(row);i++;
  }
  return output;
}

export async function captionFingerprint(rows:EditorCue[],input:CaptionInput,owners:number[],
    config:import("./review.js").LlmConfig|"codex"){
  const provider=config==="codex"?config:[config.baseUrl,config.model];
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(
    ["semantic-punctuation-v2",input,owners.map(i=>rows[i].source),provider])));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
