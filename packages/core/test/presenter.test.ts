import { describe, expect, it } from "vitest";
import { clipEnd, defaultLayout, validateLayout, type VisualClip } from "../src/presenter.js";

const demo: VisualClip = {
  path: "demo.mp4", kind: "video", start: 0, from: 0, to: 4, sourceDuration: 4,
  holds: [{ at: 1, extra: 2 }, { at: 3, extra: 1 }],
};
const still: VisualClip = { path: "slide.png", kind: "image", start: 7, from: 0, to: 1, holds: [] };

describe("presenter timeline", () => {
  it("accepts adjacent clips and gaps after frame holds", () => {
    expect(clipEnd(demo)).toBe(7);
    for (const start of [7, 7.5]) {
      validateLayout({ ...defaultLayout(), clips: [{ ...still, start }, demo] }, 9);
    }
  });
  it("reports the offending clip after a hold overlaps the next visual", () => {
    expect(() => validateLayout({ ...defaultLayout(), clips: [demo, { ...still, start: 6 }] }, 8))
      .toThrow("6.00");
  });
  it("detects an invalidated timeline when narration becomes shorter", () => {
    expect(() => validateLayout({ ...defaultLayout(), clips: [demo] }, 6)).toThrow("超出口播结尾");
  });
  it("rejects holds outside the trimmed media and trims beyond the source", () => {
    expect(() => validateLayout({ ...defaultLayout(), clips: [{ ...demo, from: 2 }] }, 8)).toThrow("定格帧");
    expect(() => validateLayout({ ...defaultLayout(), clips: [{ ...demo, to: 5 }] }, 8)).toThrow("素材结尾");
  });
});

it("maps portrait crop and placement independently for each clip, including legacy layouts",async()=>{
  const {circleGeometry}=await import("../src/presenter.js");
  const {presenterGraph}=await import("../src/presenter-graph.js");
  const layout=defaultLayout();
  const circle={...layout.circle,cropSize:.5,focusX:0,focusY:1,x:0,y:0,size:.25};
  expect(circleGeometry(circle,160,96)).toEqual({crop:48,size:24,sx:0,sy:48,x:0,y:0});
  expect(circleGeometry(layout.circle,96,160).crop).toBe(96);
  layout.clips=[{...demo,circle},still];
  const graph=presenterGraph(layout,{width:160,height:96,fps:10,codec:"h264"},8);
  expect(graph.script).toContain("[head0]crop=48:48:0:48");
  expect(graph.script).toContain("[head1]crop=96:96:32:0");
});

it("decodes a shared recording once and packs adjacent forward cuts with the same placement",async()=>{
  const {presenterGraph}=await import("../src/presenter-graph.js");
  const clip={...demo,holds:[],to:20,sourceDuration:20,visibleDuration:2};
  const layout={...defaultLayout(),clips:[clip,{...clip,start:2,offset:8},{...clip,start:4,offset:1}, {...still,start:6}]};
  const graph=presenterGraph(layout,{width:160,height:96,fps:10,codec:"h264"},7);
  expect(graph.args).toEqual(["-i",demo.path,"-i",still.path]);
  expect(graph.inputCount).toBe(2);
  expect(graph.script).toContain("gte(t,8)*lt(t,10)");
  expect(graph.script).toContain("split=4");
  expect(graph.script).toContain("[2:v]");
});

it("uses the verified seek origin for a later main-track clip",async()=>{
  const {presenterGraph}=await import("../src/presenter-graph.js");
  const clip={...demo,holds:[],from:0,to:60,sourceDuration:60,offset:40,visibleDuration:2};
  const graph=presenterGraph({...defaultLayout(),clips:[clip,{...clip,start:2,offset:45}]},{width:160,height:96,fps:10,codec:"h264"},4,false,new Map([[demo.path,39]]));
  expect(graph.args).toEqual(["-ss","39","-i","demo.mp4"]);
  expect(graph.script).toContain("gte(t,6)*lt(t,8)");
});
