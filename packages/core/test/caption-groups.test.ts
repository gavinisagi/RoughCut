import {it,expect,vi} from "vitest";
import {groupCaptionText,parseCaptionDecision,type CaptionInput} from "../src/caption-groups.js";
import {repairWhisperText} from "../src/whisper-text.js";

const input:CaptionInput={units:[["New",0,800,"s"],["ton",0,500,"s"],["下一句",2000,1000,"s"]],required:[2,3]};
it("only accepts a complete, monotonic partition with mandatory breaks",()=>{
  expect(parseCaptionDecision('{"ends":[2,3],"glue":[1]}',input)).toEqual({ends:[2,3],glue:[1],marks:[]});
  for(const ends of [[2],[3],[1,2,2,3],[2,1,3],[0,2,3],[1.2,2,3],[1,2,3,4],[]])
    expect(()=>parseCaptionDecision(JSON.stringify({ends}),input)).toThrow();
  for(const key of ["text","start","times"])
    expect(()=>parseCaptionDecision(JSON.stringify({ends:[2,3],[key]:123}),input)).toThrow();
  expect(()=>parseCaptionDecision('{"ends":[2,3],"glue":[2]}',input)).toThrow();
});
it("uses one compact HTTP request and accepts no generated text",async()=>{
  const mock=vi.spyOn(globalThis,"fetch").mockResolvedValue(Response.json({
    choices:[{message:{content:JSON.stringify({ends:[2,3],glue:[1]})}}]}));
  try{
    const result=await groupCaptionText(input,{baseUrl:"https://example.invalid/v1",model:"test",apiKey:"test"},new AbortController().signal);
    expect(result.ends).toEqual([2,3]);
    expect(mock).toHaveBeenCalledTimes(1);
    const request=JSON.parse(String(mock.mock.calls[0][1]?.body));
    expect(JSON.parse(request.messages[1].content)).toEqual({...input,units:input.units.map((u,i)=>[i+1,...u])});
  }finally{mock.mockRestore();}
});
it("recovers a split UTF-8 character without guessing timing",()=>{
  const raw=Buffer.from("图");
  const bytes=Buffer.concat([Buffer.from('{"transcription":[{"text":"连'),raw.subarray(0,2),
    Buffer.from('"},{"text":"'),raw.subarray(2),Buffer.from('带封面"}]}')]);
  const rows=JSON.parse(bytes.toString()).transcription;
  repairWhisperText(bytes,rows);
  expect(rows).toEqual([{text:"连图"},{text:"带封面"}]);
});

it("resolves only existing anchors and safe punctuation, never a rewrite",()=>{
  const data:CaptionInput={units:[["比如说这是书",0,2000,"s"],["你觉得呢？",0,1100,"s"]],required:[2]};
  const read=(marks:string[])=>parseCaptionDecision(JSON.stringify({ends:[1,2],glue:[],marks}),data);
  expect(read(["1/比如说，","1。","1。","2？","1/不存在，"]).marks).toEqual([
    {id:1,at:3,mark:"，"},{id:1,at:6,mark:"。"}]);
  for(const item of ["1改写","1。！","0。","3，"])expect(()=>read([item])).toThrow();
});
