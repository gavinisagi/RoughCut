import { circleGeometry, clipEnd, expandBackground, type VisualClip, type PresenterLayout } from "./presenter.js";
import type { VideoStreamInfo } from "./types.js";

// Keep ascending source windows on one decoder and close the gaps in source time.
export function packedVideo(ranges: [number,number][]) {
  const num=(n:number)=>Number(n.toFixed(9));
  const select=ranges.map(([a,b])=>`gte(t,${num(a)})*lt(t,${num(b)})`).join("+");
  const shifts=ranges.slice(1).map(([a],i)=>`-${num(Math.max(0,a-ranges[i][1]))}*gte(T,${num(a)})`).join("");
  return `trim=end=${num(ranges.at(-1)![1])},select='${select}',settb=AVTB,setpts='(T-${num(ranges[0][0])}${shifts})/TB'`;
}
function sourceStart(c:VisualClip){return c.from+(c.offset??0);}
function plain(c:VisualClip){
  return c.kind==="video"&&!c.holds.length&&!c.speeds?.length&&sourceStart(c)+clipEnd(c)-c.start<=c.to+1e-7;
}
function runs(layout:PresenterLayout){
  const groups:VisualClip[][]=[];
  for(const clip of layout.clips){
    const group=groups.at(-1),prev=group?.at(-1);
    if(prev&&plain(prev)&&plain(clip)&&prev.path===clip.path&&Math.abs(clipEnd(prev)-clip.start)<1e-7&&
      sourceStart(prev)+clipEnd(prev)-prev.start<=sourceStart(clip)+1e-7&&
      JSON.stringify(prev.circle??layout.circle)===JSON.stringify(clip.circle??layout.circle)&&
      JSON.stringify(prev.framing)===JSON.stringify(clip.framing))group!.push(clip);
    else groups.push([clip]);
  }
  return groups;
}

function expandedLayout(layout: PresenterLayout): PresenterLayout {
  return {...layout, clips:layout.clips.flatMap(expandBackground)};
}

export function presenterSeekTargets(layout: PresenterLayout) {
  const clips = expandedLayout(layout).clips;
  const targets = new Map<string, number>();
  for (const clip of clips) {
    const start = plain(clip) ? sourceStart(clip) : 0;
    targets.set(clip.path, Math.min(targets.get(clip.path) ?? start, start));
  }
  return targets;
}

export function presenterGraph(layout: PresenterLayout, video: VideoStreamInfo, duration: number,
  backgroundOnly=false, verifiedSeeks: ReadonlyMap<string, number> = new Map()) {
  layout=expandedLayout(layout);
  const {circle}=layout;
  const groups=runs(layout);
  const paths=[...new Set(layout.clips.map(c=>c.path))];
  const { width, height } = video;
  const seeks=paths.map(path=>verifiedSeeks.get(path) ?? 0);
  const args=paths.flatMap((path,i)=>seeks[i]>0?["-ss",String(seeks[i]),"-i",path]:["-i",path]);
  const fullCover=!backgroundOnly&&groups.length===1&&groups[0][0].start===0&&clipEnd(groups[0].at(-1)!)>=duration-1e-7;
  const source=`[vout]fps=${video.fps||30}:start_time=0,tpad=stop_mode=clone:stop_duration=1,trim=duration=${duration}`;
  const branches=groups.map((_,i)=>`[head${i}]`).join("");
  const lines=[backgroundOnly?source+"[base]":fullCover?source+branches:source+`,split=${groups.length+1}[base]`+branches];
  let base = "base";

  groups.forEach((group,i)=>{
    const clip=group[0],input=paths.indexOf(clip.path)+1;
    const seek=seeks[input-1];
    const end=clipEnd(group.at(-1)!);
    const active = `gte(t,${clip.start})*lt(t,${end})`;
    const g = circleGeometry(clip.circle ?? circle,width,height);
    const radius = g.size/2;
    const alpha=(clip.circle??circle).shape==="square"?"255":`255*lte(hypot(X-${radius},Y-${radius}),${radius})`;
    const crop=`[head${i}]crop=${g.crop}:${g.crop}:${g.sx}:${g.sy},scale=${g.size}:${g.size}`;
    if(!backgroundOnly){
    if((clip.circle??circle).shape==="square")lines.push(crop+`[circle${i}]`);
    else {
      lines.push(`color=s=${g.size}x${g.size},trim=end_frame=1,format=gray,geq=lum='${alpha}'[mask${i}]`);
      lines.push(crop+`,format=yuv420p[face${i}];[face${i}][mask${i}]alphamerge[circle${i}]`);
    }
    }
    // Shift frames after each selected PTS; framesync repeats the selected frame in the gap.
    const extra = clip.holds.map(h => `+gt(T,${h.at + 0.000001})*${h.extra}/TB`).join("");
    const trim = clip.kind === "video" ? `trim=start=${clip.from}:end=${clip.to},` : "";
    const fps = video.fps || 30;
    const f=clip.framing??{scale:1,x:.5,y:.5};
    const shifts=(clip.speeds??[]).map(r=>`+clip(T-${r.start},0,${r.end-r.start})*(${1/r.rate}-1)/TB`).join("");
    const speedFilter=shifts?`,setpts='PTS${shifts}'`:"";
    const slice = `,tpad=stop_mode=clone:stop_duration=${Math.max(1,end-clip.start+(clip.offset ?? 0))},fps=${fps},trim=start=${clip.offset ?? 0}:duration=${end-clip.start},setpts=PTS-STARTPTS`;
    const timing=plain(clip)?packedVideo(group.map(c=>[sourceStart(c)-seek,sourceStart(c)-seek+clipEnd(c)-c.start]))+`,fps=${fps}:start_time=0`:
      `${trim}setpts='PTS-${clip.from}/TB${extra}'${speedFilter}${slice}`;
    // Place video samples on the original input clock before trimming. In a
    // sparse recording, the last frame still represents the intervening time.
    const inputClock = clip.kind === "video" ? `fps=${fps}:round=up,` : "setpts=PTS-STARTPTS,";
    lines.push(`[${input}:v]settb=AVTB,${inputClock}${timing},setpts=PTS+${clip.start}/TB,scale=${Math.max(2,2*Math.floor(width*f.scale/2))}:${Math.max(2,2*Math.floor(height*f.scale/2))}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)*${f.x}:(oh-ih)*${f.y},setsar=1[visual${i}]`);
    if(fullCover)lines.push(`[visual${i}]tpad=stop_mode=clone:stop_duration=${duration},trim=duration=${duration}[back${i}]`);
    else lines.push(`[${base}][visual${i}]overlay=enable='${active}'[back${i}]`);
    if(!backgroundOnly)lines.push(`[back${i}][circle${i}]overlay=x=${g.x}:y=${g.y}:enable='${active}'[layer${i}]`);
    base = backgroundOnly?`back${i}`:`layer${i}`;
  });
  lines.push(`[${base}]trim=duration=${duration}[composed]`);
  return { args, inputCount:paths.length, script: lines.join(";\n") };
}
