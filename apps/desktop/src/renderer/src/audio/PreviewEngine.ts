import {stretch} from "./stretch";
/**
 * Gapless playback of arbitrary [start,end] ranges of the source audio via
 * Web Audio scheduling. This is what makes "compact preview without export"
 * possible: each kept segment becomes one AudioBufferSourceNode, scheduled
 * back to back with sample accuracy.
 */

import {scheduleGain,type Envelope} from "../seams";
export interface PlayCallbacks {
  rates?:number[];
  curves?:{a:number;b:number;curve:Envelope}[];
  /** Called every animation frame with the current position in ORIGINAL time. */
  onTime?: (originalSec: number) => void;
  onEnd?: () => void;
}

export class PreviewEngine {
  private ctx: AudioContext | null = null;
  private gain:GainNode|null=null;
  volume=1;
  setVolume(value:number){
    this.volume=value;
    if(this.gain)this.gain.gain.value=value;
  }
  private buffer: AudioBuffer | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private raf = 0;
  private playing = false;

  get isPlaying(): boolean {
    return this.playing;
  }

  get ready(): boolean {
    return this.buffer !== null;
  }

  private decoded=new WeakMap<ArrayBuffer,Promise<AudioBuffer>>();
  prepare(data:ArrayBuffer):Promise<AudioBuffer>{
    const cached=this.decoded.get(data);if(cached)return cached;
    this.ctx??=new AudioContext();
    if(!this.gain){this.gain=this.ctx.createGain();this.gain.connect(this.ctx.destination);this.gain.gain.value=this.volume;}
    const pending=this.ctx.decodeAudioData(data.slice(0));
    this.decoded.set(data,pending);
    pending.catch(()=>this.decoded.delete(data));
    return pending;
  }
  useBuffer(buffer:AudioBuffer){this.buffer=buffer;}

  unload(): void {
    this.stop();
    this.buffer = null;
  }

  /**
   * Play the given original-time ranges seamlessly in order.
   * Ranges must be sorted, non-overlapping, within buffer duration.
   */
  play(ranges: [number, number][], cbs: PlayCallbacks = {}): void {
    if (!this.ctx || !this.buffer) return;
    this.stop();
    const ctx = this.ctx;
    void ctx.resume();

    const clean = ranges
      .map(([s,e],i)=>({s:Math.max(0,s),e:Math.min(this.buffer!.duration,e),rate:cbs.rates?.[i]??1}))
      .filter(p=>p.e-p.s>.005)
      .map(p=>({...p,buffer:p.rate===1?this.buffer!:stretch(ctx,this.buffer!,p.s,p.e,p.rate)}));
    if (clean.length === 0) {
      cbs.onEnd?.();
      return;
    }

    const t0 = ctx.currentTime + 0.06;
    // compactStart[i] = compact-time offset at which range i begins.
    const compactStart: number[] = [];
    let acc = 0;
    for (const {s,e,rate} of clean) {
      compactStart.push(acc);
      acc += (e-s)/rate;
    }
    const totalCompact = acc;

    this.playing = true;
    for (let i = 0; i < clean.length; i++) {
      const {s,e,rate,buffer}=clean[i];
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const curve=cbs.curves?.find(p=>s>=p.a-.0005&&e<=p.b+.0005)?.curve;
      if(curve?.length){
        const gain=ctx.createGain();src.connect(gain);gain.connect(this.gain!);
        scheduleGain(gain.gain,curve,s,e,t0+compactStart[i],rate);
        src.onended=()=>gain.disconnect();
      }else src.connect(this.gain!);
      src.start(t0+compactStart[i],rate===1?s:0,(e-s)/rate);
      this.sources.push(src);
    }

    const tick = () => {
      if (!this.playing) return;
      const el = ctx.currentTime - t0;
      if (el >= totalCompact) {
        const last = clean[clean.length - 1];
        cbs.onTime?.(last.e);
        this.stopInternal();
        cbs.onEnd?.();
        return;
      }
      if (el >= 0) {
        // Find the active range (linear scan is fine: few hundred max).
        let idx = 0;
        while (idx + 1 < clean.length && compactStart[idx + 1] <= el) idx++;
        const orig = clean[idx].s + (el - compactStart[idx])*clean[idx].rate;
        cbs.onTime?.(orig);
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.stopInternal();
  }

  private stopInternal(): void {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const src of this.sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.sources = [];
  }
}

export const engine = new PreviewEngine();

/** Intersect keep-segments with a [from, to] window (for cut auditioning). */
export function clipRanges(
  segments: [number, number][],
  from: number,
  to: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, e] of segments) {
    const cs = Math.max(s, from);
    const ce = Math.min(e, to);
    if (ce - cs > 0.005) out.push([cs, ce]);
  }
  return out;
}

/** Keep-segments from a given original time onward. */
export function rangesFrom(segments: [number, number][], from: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, e] of segments) {
    if (e <= from) continue;
    out.push([Math.max(s, from), e]);
  }
  return out;
}
