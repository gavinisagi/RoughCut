import { circleGeometry, clipEnd, type PresenterLayout } from "./presenter.js";
import type { VideoStreamInfo } from "./types.js";

export function presenterGraph(layout: PresenterLayout, video: VideoStreamInfo, duration: number) {
  const { circle, clips } = layout;
  const { width, height } = video;

  const args: string[] = [];
  const lines = [`[vout]fps=${video.fps || 30},tpad=stop_mode=clone:stop_duration=1,trim=duration=${duration},split=${clips.length+1}[base]${clips.map((_,i)=>`[head${i}]`).join("")}`];
  let base = "base";

  clips.forEach((clip, i) => {
    args.push("-i", clip.path);
    const end = clipEnd(clip);
    const active = `gte(t,${clip.start})*lt(t,${end})`;
    const g = circleGeometry(clip.circle ?? circle,width,height);
    const radius = g.size/2;
    const alpha=(clip.circle??circle).shape==="square"?"255":`255*lte(hypot(X-${radius},Y-${radius}),${radius})`;
    lines.push(`[head${i}]crop=${g.crop}:${g.crop}:${g.sx}:${g.sy},scale=${g.size}:${g.size},format=yuva444p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='${alpha}'[circle${i}]`);
    // Shift frames after each selected PTS; framesync repeats the selected frame in the gap.
    const extra = clip.holds.map(h => `+gt(T,${h.at + 0.000001})*${h.extra}/TB`).join("");
    const trim = clip.kind === "video" ? `trim=start=${clip.from}:end=${clip.to},` : "";
    const fps = video.fps || 30;
    const f=clip.framing??{scale:1,x:.5,y:.5};
    const shifts=(clip.speeds??[]).map(r=>`+clip(T-${r.start},0,${r.end-r.start})*(${1/r.rate}-1)/TB`).join("");
    const speedFilter=shifts?`,setpts='PTS${shifts}'`:"";
    const slice = `,tpad=stop_mode=clone:stop_duration=${Math.max(1,end-clip.start+(clip.offset ?? 0))},fps=${fps},trim=start=${clip.offset ?? 0}:duration=${end-clip.start},setpts=PTS-STARTPTS`;
    lines.push(`[${i+1}:v]settb=AVTB,setpts=PTS-STARTPTS,${trim}setpts='PTS-${clip.from}/TB${extra}'${speedFilter}${slice},setpts=PTS+${clip.start}/TB,scale=${Math.max(2,2*Math.floor(width*f.scale/2))}:${Math.max(2,2*Math.floor(height*f.scale/2))}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)*${f.x}:(oh-ih)*${f.y},setsar=1[visual${i}]`);
    lines.push(`[${base}][visual${i}]overlay=enable='${active}'[back${i}]`);
    lines.push(`[back${i}][circle${i}]overlay=x=${g.x}:y=${g.y}:enable='${active}'[layer${i}]`);
    base = `layer${i}`;
  });
  lines.push(`[${base}]trim=duration=${duration}[composed]`);
  return { args, script: lines.join(";\n") };
}
