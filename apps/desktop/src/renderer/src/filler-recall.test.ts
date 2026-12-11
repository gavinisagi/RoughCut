import {describe,expect,it} from "vitest";
import {applyFillers,cleanCandidate,recallFillers} from "./filler-cuts";
import {uncutPlan,DEFAULT_PARAMS} from "@roughcut/core/pure";
import type {Project} from "./project";

function fixture(text:string):Project{
  const media={path:"sample.wav",format:"wav",video:null,durationSec:3,sizeBytes:10,audio:{codec:"pcm_s16le",sampleRate:16000,channels:1}};
  const plan=uncutPlan(media,DEFAULT_PARAMS);
  plan.transcript={engine:"fixture",reviewedBy:null,language:"zh",segments:[{id:1,text,start:0,end:3,dropped:false}]};
  return {clips:[{id:"main",asset:"asset",plan}],assets:[{id:"asset",media}],backgrounds:[],selected:"main"};
}

describe("in-sentence filler recall",()=>{
  it("retains a listening window when both recognizers lack word boundaries",async()=>{
    const project=fixture("然后因为我们开始了");
    const [cue]=await recallFillers(project,[],async()=>({text:"然后因为我们开始了"}),new Map());
    expect(cue).toMatchObject({phrase:"然后",listenOnly:true,a:0,b:3});
    expect(cleanCandidate(cue,new Float32Array(600),.01)).toBe(false);
    expect(()=>applyFillers(project,[cue])).toThrow();
  });
  it("finds an omitted hesitation inside a caption and checks its edges",async()=>{
    const [cue]=await recallFillers(fixture("因为这样"),[],async()=>({text:"因为呃这样",words:[
      {text:"因为",start:0,end:.5},{text:"呃",start:.7,end:1},{text:"这样",start:1.2,end:2}
    ]}),new Map());
    expect(cue).toMatchObject({phrase:"呃",start:.7,end:1,listenOnly:false});
    const peaks=new Float32Array(600);
    expect(cleanCandidate(cue,peaks,.01)).toBe(true);
    peaks[200]=.5;
    expect(cleanCandidate(cue,peaks,.01)).toBe(false);
  });
  it("probes a voiced island even when the sentence has no words and local ASR misses the hesitation",async()=>{
    const project=fixture("然后因为这样");
    const peaks=new Float32Array(600);
    peaks.fill(.2,100,160);
    const rows=await recallFillers(project,[],async(_path,spans)=>({
      text:spans[0].end-spans[0].start>2?"然后因为这样":""
    }),new Map([["sample.wav",{peaks,hop:.01}]]));
    const island=rows.find(c=>c.phrase==="句内疑似发声");
    expect(island?.listenOnly).toBe(true);
    expect(island!.b-island!.a).toBeLessThan(.5);
    expect(rows.some(c=>c.phrase==="然后")).toBe(true);
  });

});
