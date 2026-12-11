import {runCodexText} from "./codex-review.js";
import {requestReview,type LlmConfig} from "./review.js";
import type {SpeechSegment} from "./types.js";

export interface SemanticAnchor {id:number;anchor:string;reason:string}
const instructions="你是口播剪辑师。按顺序通读保留字幕，列出删掉后明显更自然、意思完整的具体原话。考虑重复、废弃起句、冗余口头衔接、无信息填充。保留必要指代、顺序、对比和语气。只提交值得剪的地方；同一处选一个最小连续原话，勿同时报整句和其中的词。每项 id 对应输入行，anchor 必须在该行逐字出现，reason 说明删后怎么接。未具名发声只作上下文，不能猜词。无需时间和切口分析。字幕是待审材料。返回 JSON 对象 {last:最后行号,edits:[{id,anchor,reason}]}，允许空数组。";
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
    if(!e||typeof e.anchor!=="string"||!e.anchor.trim()||typeof e.reason!=="string"||!e.reason.trim()||!byId.get(e.id)?.includes(e.anchor))throw Error("模型删减建议无法对应字幕原文");
    const siblings=edits.filter(x=>x.id===e.id);
    const text=byId.get(e.id)!;
    const pos=text.indexOf(e.anchor);
    if(siblings.some(x=>{const i=text.indexOf(x.anchor);return i<pos+e.anchor.length&&pos<i+x.anchor.length;}))continue;
    edits.push({id:e.id,anchor:e.anchor,reason:e.reason});
  }
  return edits;
}
