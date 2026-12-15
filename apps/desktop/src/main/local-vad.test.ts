import {adaptiveDraft,analyzePcm,DEFAULT_PARAMS,recommendPauses,uncutPlan} from "@roughcut/core";
import {speechFixture} from "../../../../scripts/adaptive-fixture.mjs";
import { expect, it, vi } from "vitest";
import { voiceFrames } from "./local-vad";

it("keeps local VAD offline and degrades safely when WASM is unavailable",async()=>{
  const network = vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("offline"));
  try {
    const pcm = Buffer.alloc(16000*2+2);
    expect(await voiceFrames(pcm)).toEqual(new Uint8Array(101));
    expect(await voiceFrames(pcm,async()=>{throw Error("no WASM");})).toBeUndefined();
    expect(network).not.toHaveBeenCalled();
  } finally {network.mockRestore();}
});


it.each([-35,-65])("protects the soft release and skips a sudden noise burst (%i dBFS)",async db=>{
  for(const surge of [false,true]){
    const pcm=speechFixture(db,surge);
    const audio=analyzePcm(pcm,16000);
    const advice=recommendPauses(audio,await voiceFrames(pcm));
    if(advice.reason!=="ready")throw Error(advice.reason);
    const plan=uncutPlan({path:"speech.wav",format:"wav",sizeBytes:pcm.length,durationSec:6,audio:null,video:null},DEFAULT_PARAMS);
    const draft=adaptiveDraft(plan,audio,advice,{})!;
    expect(draft.cuts.length).toBe(surge?1:2);
    expect(draft.cuts[0].remove[0]).toBeGreaterThan(surge?3.58:1.32);
    expect(draft.cuts.at(-1)!.remove[1]).toBeLessThan(4.48);
  }
});

it("detects the same joins over broadband noise with a 95 Hz fan hum",async()=>{
  const pcm=speechFixture(-35);
  for(let i=0;i<pcm.length/2;i++){
    const hum=Math.round(240*Math.sin(i/16000*2*Math.PI*95));
    pcm.writeInt16LE(pcm.readInt16LE(i*2)+hum,i*2);
  }
  const audio=analyzePcm(pcm,16000);
  const advice=recommendPauses(audio,await voiceFrames(pcm));
  if(advice.reason!=="ready")throw Error(advice.reason);
  expect(advice.windows.filter(([a,b])=>(b-a)*audio.hopSec>=advice.params.minSilence)).toHaveLength(2);
  expect(advice.params.thresholdDb).toBeGreaterThan(-35);
});
