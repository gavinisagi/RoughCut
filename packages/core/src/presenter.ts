import {speedParts,toOutput,validateSpeeds,type SpeedRange} from "./speed.js";
export interface PresenterCircle {
  x: number; y: number; size: number;
  shape?: "circle" | "square";
  focusX: number; focusY: number; cropSize?: number;
}

export function circleGeometry(circle: PresenterCircle, width: number, height: number) {
  const scale = Math.min(width,height);
  const even = (n: number) => Math.max(2,2*Math.floor(n/2));
  const crop = even(scale*(circle.cropSize ?? 1)), size = even(scale*circle.size);
  return {crop,size,sx:(width-crop)*circle.focusX,sy:(height-crop)*circle.focusY,
    x:(width-size)*circle.x,y:(height-size)*circle.y};
}

export interface VisualClip {
  speeds?:SpeedRange[];
  cuts?:[number,number][];
  instanceId?:string;
  framing?:{x:number;y:number;scale:number};
  circle?: PresenterCircle;
  path: string;
  kind: "image" | "video";
  start: number;
  from: number;
  to: number;
  offset?: number;
  visibleDuration?: number;
  sourceDuration?: number;
  holds: { at: number; extra: number }[];
}

export interface PresenterLayout {
  mode: "full" | "circle";
  circle: PresenterCircle;
  clips: VisualClip[];
}

export function defaultLayout(): PresenterLayout {
  return { mode: "full", circle: { x: .95, y: .95, size: .28, focusX: .5, focusY: .5 }, clips: [] };
}

export function clipEnd(c: VisualClip): number {
  if (c.visibleDuration !== undefined) return c.start + c.visibleDuration;
  return c.start+toOutput(backgroundParts(c));
}

export function validateLayout(layout: PresenterLayout, duration: number): void {
  if (!["full", "circle"].includes(layout.mode)) throw Error("无效的构图模式");
  for (const circle of [layout.circle,...layout.clips.map(c => c.circle ?? layout.circle)]) {
  if(circle.shape!==undefined && circle.shape!=="circle" && circle.shape!=="square")throw Error("无效的主轨画面形状");
  const { x, y, size, focusX, focusY, cropSize = 1 } = circle;
  if (![x, y, size, focusX, focusY,cropSize].every(v => Number.isFinite(v) && v >= 0 && v <= 1) || size < .1 || cropSize < .03)
    throw Error("圆窗参数超出范围");
  }
  let previousEnd = 0;
  for (const c of [...layout.clips].sort((a,b) => a.start-b.start)) {
    if(c.speeds)validateSpeeds(c.speeds);
    if(c.cuts){
      let end=0;
      const duration=c.to-c.from+c.holds.reduce((sum,h)=>sum+h.extra,0);
      for(const [a,b] of c.cuts){
        if(c.kind!=="video"||!Number.isFinite(a)||!Number.isFinite(b)||a<end||b<=a||b>duration+1e-6)throw Error("背景切点无效");
        end=b;
      }
    }
    if(c.framing && (![c.framing.x,c.framing.y,c.framing.scale].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||c.framing.scale<.2))throw Error("背景构图参数无效");
    if (!c.path || !["image","video"].includes(c.kind) || ![c.start,c.from,c.to].every(Number.isFinite) ||
        c.from < 0 || c.to <= c.from || c.start < 0) throw Error("请填写有效的素材和起止时间");
    if (c.sourceDuration !== undefined && c.to > c.sourceDuration + 1e-6) throw Error("出点超出素材结尾");
    for (const h of c.holds) {
      if (c.kind !== "video" || !Number.isFinite(h.at) || !Number.isFinite(h.extra) ||
          h.at < c.from || h.at >= c.to || h.extra <= 0) throw Error("定格帧须位于素材入点和出点之间，延长时长须大于零");
    }
    if (c.start < previousEnd - 1e-6) throw Error(`第 ${c.start.toFixed(2)} 秒的素材与前一段重叠`);
    previousEnd = clipEnd(c);
    if (previousEnd > duration + 1e-6) throw Error(`素材结束于 ${previousEnd.toFixed(2)} 秒，超出口播结尾`);
  }
}

type Interval = [number, number];

/** Project an authored output timeline through source time into the edited cut. */
export function retimeLayout(layout: PresenterLayout, authored: Interval[], current: Interval[]): PresenterLayout {
  if (JSON.stringify(authored) === JSON.stringify(current)) return layout;
  const clips: VisualClip[] = [];
  let dst = 0;
  for (const [a,b] of current) {
    let src = 0;
    for (const [p,q] of authored) {
      const left = Math.max(a,p), right = Math.min(b,q);
      if (left < right) {
        const lo = src + left - p, hi = src + right - p;
        for (const clip of layout.clips) {
          const begin = Math.max(lo,clip.start), end = Math.min(hi,clipEnd(clip));
          if (begin < end) clips.push({...clip,start:dst + left-a + begin-lo,
            offset:(clip.offset ?? 0) + begin-clip.start, visibleDuration:end-begin});
        }
      }
      src += q-p;
    }
    dst += b-a;
  }
  return {...layout,clips};
}


export function backgroundParts(c:VisualClip){
  const end=c.to-c.from+c.holds.reduce((sum,h)=>sum+h.extra,0);
  const kept:Interval[]=[];
  let start=0;
  for(const [a,b] of c.cuts??[]){
    if(a>start)kept.push([start,a]);
    start=b;
  }
  if(end>start)kept.push([start,end]);
  return speedParts(kept,c.speeds);
}

/** Expand internal cuts only for consumers that render separate source windows. */
export function expandBackground(c:VisualClip):VisualClip[]{
  if(!c.cuts?.length)return [c];
  const base=backgroundParts({...c,cuts:undefined});
  let elapsed=0;
  return backgroundParts(c).flatMap(part=>{
    const from=elapsed;
    elapsed+=(part.end-part.start)/part.rate;
    const offset=c.offset??0;
    const a=Math.max(from,offset),b=Math.min(elapsed,offset+clipEnd(c)-c.start);
    if(b<=a+1e-7)return [];
    return [{...c,cuts:undefined,start:c.start+a-offset,
      offset:toOutput(base,part.start)+(a-from),visibleDuration:b-a}];
  });
}
