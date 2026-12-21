import { expect, it } from "vitest";
import { parseWhisperSegments, timedWhisperRows } from "../src/transcribe.js";
import { assertPlan, buildPlan, normalizePlan, withSegmentDropped, withTranscript } from "../src/plan.js";
import { DEFAULT_PARAMS, type Transcript } from "../src/types.js";

const rows = timedWhisperRows([
  {start:0.4,end:2.4,text:"first"}, {start:2.4,end:6.15,text:"middle"}, {start:6.4,end:9.7,text:"last"},
], 10);
const transcript: Transcript = {engine:"test", reviewedBy:null, timingSource:"whisper", segments:rows};
const plan = buildPlan({path:"fixture.wav",format:"wav",durationSec:10,sizeBytes:0,video:null,audio:null},
  {sampleRate:16000,hopSec:.01,windowSec:.02,rmsDb:new Float32Array(1000),peaks:new Float32Array(),durationSec:10}, DEFAULT_PARAMS);

it("preserves three ASR rows in continuous speech and removes only the chosen interval", () => {
  const timed = withTranscript(plan, transcript);
  expect(timed.cuts).toEqual([]);
  expect(timed.transcript?.segments).toHaveLength(3);
  const dropped = withSegmentDropped(timed, 2, true);
  expect(dropped.keepSegments).toEqual([[0,2.4],[6.15,10]]);
  expect(normalizePlan(assertPlan(JSON.parse(JSON.stringify(dropped))))).toEqual(dropped);
  expect(withSegmentDropped(dropped,2,false)).toEqual(timed);
});
it("keeps an existing veto across transcription", () => {
  const cut = {id:1,kind:"pause" as const,pause:[0,1] as [number,number],remove:[0,.8] as [number,number],removedDuration:.8,enabled:false};
  expect(withTranscript({...plan,cuts:[cut]},transcript).cuts).toEqual([cut]);
});
it("keeps a genuine single result and invalid texts without creating a cut", () => {
  expect(timedWhisperRows([{start:1,end:3,text:"only"}],10)[0]).toMatchObject({start:1,end:3});
  for (const [start,end] of [[NaN,1],[2,1],[9,11],[0,Infinity]]) {
    const segments = timedWhisperRows([{start,end,text:"unlocated"}],10);
    expect(segments[0]).toMatchObject({text:"unlocated",timingUnavailable:true});
    expect(withSegmentDropped(withTranscript(plan,{...transcript,segments}),1,true).cuts).toEqual([]);
  }
});
it("retains saved v2 boundaries and edits", () => {
  const legacy = { ...plan, schemaVersion:2, transcript:{engine:"old",reviewedBy:null,segments:[rows[0]]} };
  expect(assertPlan(legacy)).toEqual({...legacy,schemaVersion:8});
});

it("reassembles split UTF-8 tokens only with exact row text and reliable times",()=>{
  function parse(text:string,end:number){
    const raw=JSON.stringify({transcription:[{text,offsets:{from:0,to:500},tokens:[
      {text:"A1",offsets:{from:0,to:100}},{text:"B2",offsets:{from:100,to:end}},
      {text:"面",offsets:{from:300,to:500}}]}]});
    const bytes=Buffer.from(raw);
    const split=Buffer.concat([bytes.subarray(0,bytes.indexOf("A1")),Buffer.from("页").subarray(0,2),
      bytes.subarray(bytes.indexOf("A1")+2,bytes.indexOf("B2")),Buffer.from("页").subarray(2),bytes.subarray(bytes.indexOf("B2")+2)]);
    return timedWhisperRows(parseWhisperSegments(split),1)[0].words;
  }
  expect(parse("页面",300)).toEqual([{text:"页",start:0,end:.3},{text:"面",start:.3,end:.5}]);
  expect(parse("界面",300)).toBeUndefined();
  expect(parse("页面",100)).toBeUndefined();
});
