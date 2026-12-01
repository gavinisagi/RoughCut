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
