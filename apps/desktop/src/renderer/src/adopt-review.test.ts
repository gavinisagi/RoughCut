import {expect,it,vi} from "vitest";
import {DEFAULT_PARAMS,uncutPlan,type SpeechSegment} from "@roughcut/core/pure";
import {adoptionPlan} from "./adopt-review";
import {proofreadClips} from "./proofread-clips";
import {project} from "./project";
import {runChapters} from "./chapter-job";
vi.mock("./store",()=>({flushCutParams:()=>{}}));

function fixture(){
  const plan=uncutPlan({path:"x",format:"wav",durationSec:10,sizeBytes:1,audio:null,video:null},DEFAULT_PARAMS);
  const segments:SpeechSegment[]=Array.from({length:8},(_,id)=>({
    id,start:id,end:id+1,dropped:false,text:"完整句"+id,verdict:"review"
  }));
  plan.transcript={engine:"test",segments,proofread:true,reviewedBy:"codex",timingSource:"whisper"};
  return {plan,segments};
}

it("includes review and drop but protects user choices, untimed rows, notes and alignment conflicts",()=>{
  const {plan,segments}=fixture();
  segments[0].restoredByUser=true;
  segments[1].timingUnavailable=true;
  segments[2].alignment="两路一致";
  segments[3].captionParts=["手动"];
  segments[4].verdict="drop";
  segments[6].verdict="keep";
  segments[6].captionFixes=[{original:"完",replacement:"完备",start:0,accepted:false,reason:"test",uncertain:true,skippedByUser:true}];
  const next=adoptionPlan(plan,new Set([7]));
  expect(next.cuts).toBe(2);
  expect(next.after.transcript!.segments.filter(s=>s.dropped).map(s=>s.id)).toEqual([4,5]);
  expect(next.after.transcript!.segments[6].captionFixes![0].accepted).toBe(false);
  expect(segments.every(s=>!s.dropped)).toBe(true);
});

it("proofreads two independent clocks once without crossing source boundaries",async()=>{
  const {segments}=fixture();
  const send=vi.fn(async(rows:SpeechSegment[])=>{
    expect(rows.map(r=>r.id)).toEqual([1,2,3,4]);
    return {fixes:{3:[{original:"完",replacement:"完备",start:0,accepted:false,reason:"test",uncertain:false}]},
      boundaries:[{previous:2,next:3,prefix:"完整",accepted:false},{previous:3,next:4,prefix:"完整",accepted:false}]};
  });
  const result=await proofreadClips(new Map([["a",segments.slice(0,2)],["b",segments.slice(0,2)]]),send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(result.get("a")).toEqual({fixes:{},boundaries:[]});
  expect(result.get("b")!.fixes[0][0].replacement).toBe("完备");
  expect(result.get("b")!.boundaries).toEqual([{previous:0,next:1,prefix:"完整",accepted:false}]);
});

it("reuses chapter work for identical input and honors explicit reanalysis",async()=>{
  const analyzeChapters=vi.fn(async()=>[]);
  vi.stubGlobal("window",{roughcut:{chapterFingerprint:JSON.stringify,analyzeChapters}});
  try{
    project.setState({clips:[{id:"a",asset:"a",plan:fixture().plan}]});
    await runChapters(undefined,true);await runChapters(undefined,true);
    expect(analyzeChapters).toHaveBeenCalledTimes(1);
    await runChapters();
    expect(analyzeChapters).toHaveBeenCalledTimes(2);
    project.setState({clips:[{id:"b",asset:"b",plan:fixture().plan,speeds:[{start:0,end:1,rate:2}]}]});
    await runChapters(undefined,true);
    expect(analyzeChapters).toHaveBeenCalledTimes(3);
  }finally{vi.unstubAllGlobals();}
});
