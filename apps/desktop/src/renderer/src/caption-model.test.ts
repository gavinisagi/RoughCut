import {describe,it,expect,vi} from "vitest";
import {DEFAULT_PARAMS,uncutPlan} from "@roughcut/core/pure";
import {captionCandidates,equivalentLength,modelLayout} from "./caption-model";
import {organizeTimeline} from "./caption-organize";
import {sourceCues,projectCues,editCaptions,checkChanges} from "./project-captions";

const media={path:"x",format:"wav",sizeBytes:1,audio:null,video:null,durationSec:15};
const fixture=()=>{
  const plan=uncutPlan(media,DEFAULT_PARAMS);
  plan.transcript={engine:"test",timingSource:"whisper",reviewedBy:null,segments:[
    "这个项目说明文档里面其实讲了","我是怎么做的","然后以及最后呈现出来的一些效果","明天继续。"
  ].map((text,i)=>({id:i+1,text,dropped:false,start:[0,2,3.58,10][i],end:[2,3,6,11][i]}))};
  return [{plan,id:"x",asset:"x"}];
};
describe("Whisper-only grouping",()=>{
  it("retains the model's whole sentence even past the ideal length and replays edits without duplication",()=>{
    const clips=fixture(),rows=sourceCues(clips);
    expect(captionCandidates(rows).input.required).toEqual([3,4]);
    const changes={notes:[],removed:[],modelLayout:modelLayout(rows,{ends:[3,4],glue:[]},"abc")};
    const reopened=JSON.parse(JSON.stringify(changes));checkChanges(reopened);
    const output=projectCues(clips,reopened);
    expect(output).toHaveLength(2);
    expect(output[0]).toMatchObject({start:0,end:6,text:rows.slice(0,3).map(r=>r.text).join("")});
    expect(equivalentLength(output[0].text)).toBeGreaterThan(30);
    expect(equivalentLength("中文 A1。")).toBe(3.75);
    const edited=editCaptions(clips,changes,output,[{prior:output[0],next:{...output[0],text:"手动字幕"}}]);
    expect(projectCues(clips,edited).map(r=>r.text)).toEqual(["手动字幕","明天继续。"]);
    expect(captionCandidates(sourceCues(clips,edited)).input.units).toEqual([["明天继续。",0,1000,"s"]]);
    expect(()=>checkChanges({...changes,modelLayout:{fingerprint:"bad",blocks:[{keys:["x"],ends:[0],glue:[]}]}})).toThrow();
  });
  it("protects gaps, manual notes and non-Whisper timestamps",()=>{
    const clips=fixture(),rows=sourceCues(clips);
    expect(()=>modelLayout(rows,{ends:[4],glue:[]},"test")).toThrow();
    rows[1].locked=true;
    expect(captionCandidates(rows).input.required).toEqual([1,2,3]);
    delete clips[0].plan.transcript!.timingSource;
    expect(captionCandidates(sourceCues(clips)).input.units).toEqual([]);
  });
  it("exposes real word times for long cues only and accepts word joins",()=>{
    const clips=fixture(),segments=clips[0].plan.transcript!.segments;
    const first="这是一段有明确词级时间的长句，",second="这里的两部分应当根据自然停顿重新断句";
    segments[0].text=first+second;
    segments[0].words=[{text:first,start:0,end:.91},{text:second,start:1.04,end:2}];
    segments[1].text="New";segments[2].text="ton";
    const rows=sourceCues(clips,undefined,true);
    expect(captionCandidates(rows).input.units.map(u=>u[3])).toEqual(["s","w","s","s","s"]);
    const layout=modelLayout(rows,{ends:[1,2,4,5],glue:[3]},"ok");
    const output=projectCues(clips,{modelLayout:layout,notes:[],removed:[]});
    expect(output.map(c=>[c.text,c.start,c.end])).toEqual([[first,0,.91],[second,1.04,2],["Newton",2,6],["明天继续。",10,11]]);
    delete segments[0].words;
    expect(captionCandidates(sourceCues(clips,undefined,true)).input.units).toHaveLength(4);
  });
});

it("regroups short timed phrases, replays legacy groups and keeps punctuation on a singleton",()=>{
  const clips=fixture(),segments=clips[0].plan.transcript!.segments;
  segments[0].text="第一句然后开始";
  segments[0].words=[{text:"第一句",start:0,end:.8},{text:"然后开始",start:1,end:2}];
  const rows=sourceCues(clips,undefined,true);
  expect(captionCandidates(rows).input.units.map(a=>a[3])).toEqual(["s","w","s","s","s"]);
  const layout=modelLayout(rows,{ends:[1,3,4,5],glue:[],marks:[
    {id:1,at:3,mark:"。"},{id:2,at:4,mark:"，"},{id:4,at:segments[2].text!.length,mark:"。"}
  ]},"v2");
  const changes={notes:[],removed:[],modelLayout:JSON.parse(JSON.stringify(layout))};
  checkChanges(changes);
  const output=projectCues(clips,changes);
  expect(output[0]).toMatchObject({text:"第一句。",start:0,end:.8});
  expect(output[1]).toMatchObject({text:"然后开始，我是怎么做的",start:1,end:3});
  expect(output[2].text).toBe(segments[2].text+"。");
  const legacy={keys:layout.blocks[0].keys,ends:[2],glue:[]};
  expect(projectCues(clips,{...changes,modelLayout:{blocks:[legacy],fingerprint:"old"}})[0].text).toBe(segments[0].text+segments[1].text);
  changes.modelLayout.blocks[0].marks[0].mark="修改";
  expect(()=>checkChanges(changes)).toThrow();
});

it("never sends unselected text and preserves its saved grouping",async()=>{
  const clips=[...fixture(),{...fixture()[0],id:"y"}];
  const rows=sourceCues(clips);
  const old=modelLayout(rows,{ends:[3,4,7,8],glue:[]},"old");
  const captionGroups=vi.fn(async()=>({ends:[2,3,4],glue:[]}));
  vi.stubGlobal("window",{roughcut:{captionGroups}});
  try{
    const base={notes:[],removed:[],modelLayout:old};
    const options=new AbortController();
    const {after}=await organizeTimeline(clips,base,"codex",options.signal,["x"]);
    expect(captionGroups).toHaveBeenCalledWith(expect.any(String),captionCandidates(rows.slice(0,4)).input,"codex");
    expect(after.modelLayout?.blocks.slice(-2)).toEqual(old.blocks.slice(-2));
    await organizeTimeline(clips,after,"codex",options.signal,["x"]);
    expect(captionGroups).toHaveBeenCalledTimes(1);
    options.abort();
    await expect(organizeTimeline(clips,base,"codex",options.signal)).rejects.toThrow();
  }finally{vi.unstubAllGlobals();}
});
