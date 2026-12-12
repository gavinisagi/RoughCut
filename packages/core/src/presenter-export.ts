import {runFfmpeg} from "./ffmpeg.js";
import {presenterGraph, presenterSeekTargets} from "./presenter-graph.js";
import type {PresenterLayout} from "./presenter.js";
import type {VideoStreamInfo} from "./types.js";

export async function preparePresenterGraph(layout: PresenterLayout, video: VideoStreamInfo,
  duration: number, backgroundOnly = false) {
  const seeks = new Map<string, number>();
  for (const [path, start] of presenterSeekTargets(layout)) {
    // Accurate seeking can still return a frame after the requested instant
    // when the recorder leaves a gap in its video timestamps.
    for (let preroll = 1; preroll < start && preroll <= 32; preroll *= 2) {
      const seek = start - preroll;
      const {stderr} = await runFfmpeg(["-v", "info", "-ss", String(seek), "-i", path,
        "-map", "0:v:0", "-an", "-vf", "showinfo", "-frames:v", "1", "-f", "null", "-"]);
      const first = /\bn:\s*0\s+pts:\s*\S+\s+pts_time:\s*(\S+)/.exec(stderr);
      if (first && Number(first[1]) < preroll) {
        seeks.set(path, seek);
        break;
      }
    }
  }
  return presenterGraph(layout, video, duration, backgroundOnly, seeks);
}
