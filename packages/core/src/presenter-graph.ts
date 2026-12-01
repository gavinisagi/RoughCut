import { clipEnd, type PresenterLayout } from "./presenter.js";
import type { VideoStreamInfo } from "./types.js";

export function presenterGraph(layout: PresenterLayout, video: VideoStreamInfo, duration: number) {
  const { circle, clips } = layout;
  const { width, height } = video;
  const size = Math.max(2, 2 * Math.floor(Math.min(width, height) * circle.size / 2));
  const args: string[] = [];
  const lines = [`[vout]fps=${video.fps || 30},tpad=stop_mode=clone:stop_duration=1,trim=duration=${duration},split[base][head]`];
  const radius = size / 2;
  lines.push(`[head]crop='min(iw,ih)':'min(iw,ih)':(iw-ow)*${circle.focusX}:(ih-oh)*${circle.focusY},scale=${size}:${size},format=yuva444p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*lte(hypot(X-${radius},Y-${radius}),${radius})'[circle]`);
  let base = "base";
  const enabled: string[] = [];
  clips.forEach((clip, i) => {
    args.push("-i", clip.path);
    const end = clipEnd(clip);
    const active = `gte(t,${clip.start})*lt(t,${end})`;
    enabled.push(active);
    // Shift frames after each selected PTS; framesync repeats the selected frame in the gap.
    const extra = clip.holds.map(h => `+gt(T,${h.at + 0.000001})*${h.extra}/TB`).join("");
    const trim = clip.kind === "video" ? `trim=start=${clip.from}:end=${clip.to},` : "";
    const fps = video.fps || 30;
    const slice = `,tpad=stop_mode=clone:stop_duration=${Math.max(1,end-clip.start+(clip.offset ?? 0))},fps=${fps},trim=start=${clip.offset ?? 0}:duration=${end-clip.start},setpts=PTS-STARTPTS`;
    lines.push(`[${i+1}:v]settb=AVTB,setpts=PTS-STARTPTS,${trim}setpts='PTS-${clip.from}/TB${extra}'${slice},setpts=PTS+${clip.start}/TB,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1[visual${i}]`);
    lines.push(`[${base}][visual${i}]overlay=enable='${active}'[layer${i}]`);
    base = `layer${i}`;
  });
  lines.push(`[${base}][circle]overlay=x=(W-w)*${circle.x}:y=(H-h)*${circle.y}:enable='${enabled.join("+")}',trim=duration=${duration}[composed]`);
  return { args, script: lines.join(";\n") };
}
