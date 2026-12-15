import { analyzePcm } from "../src/analysis.js";
import { speechFixture } from "../../../scripts/adaptive-fixture.mjs";
import { recommendPauses } from "../src/adaptive.js";
import { describe, expect, it } from "vitest";
import { detectPauses } from "../src/detect.js";
import type { AudioAnalysis } from "../src/types.js";

const HOP = 0.01;

/** Build an AudioAnalysis from [durationSec, dbLevel] runs. */
function makeAnalysis(runs: Array<[number, number]>): AudioAnalysis {
  const frames: number[] = [];
  for (const [dur, db] of runs) {
    const count = Math.round(dur / HOP);
    for (let i = 0; i < count; i++) frames.push(db);
  }
  return {
    sampleRate: 16000,
    hopSec: HOP,
    windowSec: 0.02,
    rmsDb: Float32Array.from(frames),
    peaks: new Float32Array(frames.length * 2),
    durationSec: frames.length * HOP,
  };
}

const OPTS = { thresholdDb: -38, minSilence: 0.45 };
const SPEECH = -20;
const SILENCE = -60;

describe("detectPauses", () => {
  it("returns nothing for continuous speech", () => {
    const a = makeAnalysis([[5, SPEECH]]);
    expect(detectPauses(a, OPTS)).toEqual([]);
  });

  it("finds an interior pause with frame accuracy", () => {
    const a = makeAnalysis([
      [2, SPEECH],
      [0.8, SILENCE],
      [2, SPEECH],
    ]);
    const pauses = detectPauses(a, OPTS);
    expect(pauses).toHaveLength(1);
    expect(pauses[0].start).toBeCloseTo(2.0, 2);
    expect(pauses[0].end).toBeCloseTo(2.8, 2);
  });

  it("ignores silences shorter than minSilence", () => {
    const a = makeAnalysis([
      [2, SPEECH],
      [0.3, SILENCE],
      [2, SPEECH],
    ]);
    expect(detectPauses(a, OPTS)).toEqual([]);
  });

  it("detects head and tail silence touching the edges", () => {
    const a = makeAnalysis([
      [1, SILENCE],
      [2, SPEECH],
      [0.9, SILENCE],
    ]);
    const pauses = detectPauses(a, OPTS);
    expect(pauses).toHaveLength(2);
    expect(pauses[0].start).toBe(0);
    expect(pauses[0].end).toBeCloseTo(1.0, 2);
    expect(pauses[1].start).toBeCloseTo(3.0, 2);
    expect(pauses[1].end).toBeCloseTo(3.9, 2);
  });

  it("treats an all-silent file as one big pause", () => {
    const a = makeAnalysis([[3, SILENCE]]);
    const pauses = detectPauses(a, OPTS);
    expect(pauses).toHaveLength(1);
    expect(pauses[0].start).toBe(0);
    expect(pauses[0].end).toBeCloseTo(3.0, 2);
  });

  it("exactly-minSilence run counts as a pause", () => {
    const a = makeAnalysis([
      [1, SPEECH],
      [0.45, SILENCE],
      [1, SPEECH],
    ]);
    expect(detectPauses(a, OPTS)).toHaveLength(1);
  });
});


it("reproduces fixed-threshold missed fan gaps and a quiet tail mistaken for silence",()=>{
  const fixed=(db:number,surge=false)=>detectPauses(analyzePcm(speechFixture(db,surge),16000),
    {thresholdDb:-38,minSilence:.45});
  expect(fixed(-35)).toEqual([]);
  expect(fixed(-65)[0].start).toBeLessThan(1.32);
  expect(fixed(-65).some(p=>p.start<3.1&&p.end>2.96)).toBe(false);
  expect(fixed(-65,true).some(p=>p.start<1.8&&p.end>2.2)).toBe(false);
});


it("separates stable noise from voice and vetoes local floor changes",()=>{
  const noisy=(db:number)=>makeAnalysis([[1,-18],[1,db],[1,-18],[1,db],[1,-18]]);
  const flags=Uint8Array.from(noisy(-35).rmsDb,level=>+(level===-18));
  const thresholds=[-65,-35].map(db=>{
    const a=noisy(db);
    const advice=recommendPauses(a,flags);
    if(advice.reason!=="ready")throw Error(advice.reason);
    const p=advice.params;
    expect(p.padAfter+p.padBefore).toBeLessThanOrEqual(p.targetGap);
    expect(p.targetGap).toBeLessThanOrEqual(p.minSilence);
    expect(advice.windows).toHaveLength(2);
    a.rmsDb.fill(-24,135,150);
    expect(recommendPauses(a,flags)).toMatchObject({uncertain:1,windows:[[300,400]]});
    expect(recommendPauses(a,flags,[0,1])).toEqual({reason:"unclear"});
    return p.thresholdDb;
  });
  expect(thresholds[1]).toBeGreaterThan(thresholds[0]);
  expect(recommendPauses(noisy(-20),flags)).toEqual({reason:"unclear"});
  expect(recommendPauses(noisy(-35),undefined)).toEqual({reason:"unavailable"});
});

it("tracks recording gain and responds to the cost of a candidate cut",()=>{
  function recommend(gain:number,weak:number){
    const audio=makeAnalysis([[1,-25],[1,-60],[.5,weak],[1,-60],[1,-25]]);
    const flags=Uint8Array.from(audio.rmsDb,x=>+(x>-60));
    for(let i=0;i<audio.rmsDb.length;i++)audio.rmsDb[i]+=gain;
    const advice=recommendPauses(audio,flags);
    if(advice.reason!=="ready")throw Error(advice.reason);
    return advice.params.thresholdDb;
  }
  // With the same floor and loud syllables, a sustained mid-level word
  // would exceed the energy budget if merged into the surrounding gap.
  const baseline=recommend(0,-37);
  expect(baseline).toBeLessThanOrEqual(-37);
  expect(recommend(-9,-37)).toBe(baseline-9);
  expect(recommend(5,-37)).toBe(baseline+5);
  expect(recommend(0,-50)).toBeGreaterThan(baseline);
});

it("recovers both sides of a long pause and ignores a false VAD burst at room level",()=>{
  const audio=makeAnalysis([[1,-24],[6,-62],[.35,-44],[7,-62],[1,-24]]);
  const flags=Uint8Array.from(audio.rmsDb,x=>+(x>-62));
  flags.fill(1,270,292);
  const advice=recommendPauses(audio,flags);
  if(advice.reason!=="ready")throw Error(advice.reason);
  expect(advice.params.thresholdDb).toBeGreaterThan(-44);
  expect(advice.windows).toEqual([[100,700],[735,1435]]);
  expect(advice.uncertain).toBe(1);
});

it("derives range-local settings and does not include neighbouring pauses",()=>{
  const audio=makeAnalysis([[1,-18],[1,-50],[1,-18],[1,-74],[1,-40],[6,-74],[1,-40]]);
  const flags=Uint8Array.from(audio.rmsDb,x=>+(x>=-40));
  const advice=recommendPauses(audio,flags,[4,12]);
  if(advice.reason!=="ready")throw Error(advice.reason);
  expect(advice.floor).toBe(-74);
  expect(advice.params.thresholdDb).toBeLessThan(-40);
  expect(advice.windows).toEqual([[500,1100]]);
});
