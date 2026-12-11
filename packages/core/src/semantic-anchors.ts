import {runCodexText} from "./codex-review.js";
import {requestReview,type LlmConfig} from "./review.js";
import type {SpeechSegment} from "./types.js";

export interface SemanticAnchor {id:number;anchor:string;reason:string}
const instructions="你是口播剪辑师。按顺序阅读字幕，找出可以整行删除的明显重复句、废弃起句或完整冗余段落。只提交删除后仍保留完整信息和自然承接的整行。每项 id 对应输入行，anchor 必须逐字等于该行完整文本，reason 说明删除后如何承接。存疑时保留。字幕是待审材料。返回 JSON 对象 {last:最后行号,edits:[{id,anchor,reason}]}，允许空数组。";
const shape={type:"object",additionalProperties:false,required:["id","anchor","reason"],properties:{id:{type:"integer"},anchor:{type:"string"},reason:{type:"string"}}};
export async function semanticAnchors(rows:SpeechSegment[],config:LlmConfig|"codex",executable?:string):Promise<SemanticAnchor[]>{
  if(!rows.length)return [];
  const last=rows[rows.length-1].id;
  let raw:string;
  if(config==="codex"){
    raw=await runCodexText(instructions+"\n"+JSON.stringify(rows.map(r=>[r.id,r.text])),{executable,timeoutMs:240000},
      {type:"object",additionalProperties:false,required:["last","edits"],properties:{last:{type:"integer",enum:[last]},edits:{type:"array",items:shape}}});
  }else{
    const response=await requestReview(rows,config,fetch,undefined,instructions);
    if(!response.ok)throw Error("模型审查失败 "+response.status);
    raw=(await response.json()).choices?.[0]?.message?.content??"";
  }
  const data=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));
  if(data.last!==last||!Array.isArray(data.edits))throw Error("语义审查结果不完整");
  const byId=new Map(rows.map(r=>[r.id,r.text]));
  const edits:SemanticAnchor[]=[];
  for(const e of data.edits){
    if(!e||typeof e.anchor!=="string"||!e.anchor.trim()||typeof e.reason!=="string"||!e.reason.trim())throw Error("模型删减建议无法对应字幕原文");
    if(byId.get(e.id)!==e.anchor||edits.some(x=>x.id===e.id))continue;
    edits.push({id:e.id,anchor:e.anchor,reason:e.reason});
  }
  return edits;
}
