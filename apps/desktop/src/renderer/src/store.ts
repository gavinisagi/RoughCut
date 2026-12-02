import { outputTime } from "./stage-time";
import {project,selectedClip,updateClip} from "./project";
import {captureCaptions} from "./components/caption-render";
import { sourceKeeps, loadLayout } from "./presenter-storage";
import { create } from "zustand";
import {
  mapStageRanges, captionText,
  DEFAULT_PARAMS, addManualCut, manualCuts, normalizePlan,
  buildPlan,
  withCutEnabled,
  withSegmentDropped,
  withTranscript,
  type AnalysisParams,
  type AudioAnalysis,
  type CutPlan,
  type LlmConfig,
  type Transcript,
} from "@roughcut/core/pure";
import type { SessionPayload } from "./env";
import { clipRanges, engine, rangesFrom } from "./audio/PreviewEngine";

export type PlayMode = "idle" | "compact" | "cut" | "raw";
export type SideTab = "params" | "review" | "captions";

export interface AppSettings {
  whisperCli: string;
  whisperModel: string;
  language: string;
  reviewProvider: "http" | "codex";
  llmBaseUrl: string;
  llmKey: string;
  llmModel: string;
}

const SETTINGS_KEY = "roughcut-settings";

export function httpReviewConfig(s: AppSettings): LlmConfig {
  return { baseUrl: s.llmBaseUrl.trim() || "https://api.deepseek.com/v1",
    model: s.llmModel.trim() || "deepseek-chat", apiKey: s.llmKey.trim() };
}

function withReviewDefaults(s: AppSettings): AppSettings {
  const { baseUrl, model } = httpReviewConfig(s);
  return { ...s, llmBaseUrl: baseUrl, llmModel: model };
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return withReviewDefaults({ ...defaultSettings(), ...(JSON.parse(raw) as Partial<AppSettings>) });
  } catch {
    // corrupted settings: fall through to defaults
  }
  return withReviewDefaults(defaultSettings());
}

function defaultSettings(): AppSettings {
  return {
    whisperCli: "",
    whisperModel: "",
    language: "auto",
    reviewProvider: "http",
    llmBaseUrl: "",
    llmKey: "",
    llmModel: "",
  };
}

export function llmConfigOf(s: AppSettings): LlmConfig | "codex" | null {
  if (s.reviewProvider === "codex") return "codex";
  return s.llmKey.trim() ? httpReviewConfig(s) : null;
}

export interface ExportState {
  open: boolean;
  running: boolean;
  ratio: number;
  done: { output: string | null; audioOutput: string | null; reportPath: string | null } | null;
  error: string | null;
}

/** Can Chromium play this codec directly (hardware decoders included)? */
function probeDirectPlayback(codec: string | undefined): boolean {
  if (!codec) return false;
  const candidates: Record<string, string[]> = {
    hevc: ['video/mp4; codecs="hvc1.1.6.L153.B0"', 'video/mp4; codecs="hev1.1.6.L153.B0"'],
    h265: ['video/mp4; codecs="hvc1.1.6.L153.B0"'],
  };
  const mimes = candidates[codec.toLowerCase()];
  if (!mimes) return false;
  const v = document.createElement("video");
  return mimes.some((m) => v.canPlayType(m) !== "");
}

export interface Thumbs {
  intervalSec: number;
  bitmaps: ImageBitmap[];
}

/** Nearest thumbnail for an original-time position. */
export function thumbAt(thumbs: Thumbs | null, timeSec: number): ImageBitmap | null {
  if (!thumbs || thumbs.bitmaps.length === 0) return null;
  const idx = Math.min(
    thumbs.bitmaps.length - 1,
    Math.max(0, Math.round(timeSec / thumbs.intervalSec)),
  );
  return thumbs.bitmaps[idx];
}

interface RoughcutState {
  session: SessionPayload | null;
  videoUrl: string | null;
  /** Proxy URL once built. Playback prefers it: low-res but instant seeks. */
  proxyUrl: string | null;
  /** Proxy that arrived mid-playback; applied when playback stops. */
  pendingVideoUrl: string | null;
  proxyProgress: number | null;
  /** Low-res filmstrip for instant scrub preview (NLE-style). */
  thumbs: Thumbs | null;
  loading: string | null;
  error: string | null;
  params: AnalysisParams;
  plan: CutPlan | null;
  presenterOpen: boolean;
  manualMode: boolean;
  selection: {start: number; end: number; confirm: boolean} | null;
  auditionSelection(): void;
  commitSelection(): void;
  undoManual(): void;
  selectedCutId: number | null;
  /** Segment highlighted/expanded in the review list. */
  selectedSegmentId: number | null;
  playhead: number;
  playMode: PlayMode;
  exportState: ExportState;
  activeTab: SideTab;
  settings: AppSettings;
  settingsOpen: boolean;
  asrBusy: "transcribe" | "proofread" | "review" | null;
  asrProgress: number;
  reviewProgress?: {stage: string; done: number; total: number; since: number};
  asrError: string | null;

  history?: Awaited<ReturnType<Window["roughcut"]["stages"]>>;
  switchRoughStage(target?:number): Promise<boolean>;
  saveCutStage(group: "pause" | "segment"): Promise<boolean>;
  setStageChoices(kind: "pause" | "segment" | "manual", ids: number[], enabled: boolean): void;
  importVideo(): Promise<void>;
  openPath(path: string): Promise<void>;
  setParam<K extends keyof AnalysisParams>(key: K, value: AnalysisParams[K]): void;
  recompute(): void;
  toggleCut(id: number): void;
  selectCut(id: number | null): void;
  seek(t: number): void;
  compactRequest: number;
  playCompact(from?: number): void;
  playCut(id: number): void;
  playRaw(from?: number): void;
  stopPlayback(): void;
  /** Return to idle, applying any proxy that arrived mid-playback. */
  settlePlayback(): void;
  jumpCut(direction: 1 | -1): void;
  proxyReady(url: string): void;
  setProxyProgress(ratio: number): void;
  thumbsReady(payload: { intervalSec: number; images: ArrayBuffer[] }): Promise<void>;
  /** Called when the <video> errors on the original file: fall back to proxy. */
  videoFailed(): void;
  setExportState(patch: Partial<ExportState>): void;
  runExport(opts: { output: string; alsoAudio: boolean; crf: number; preset: string }): Promise<void>;
  savePlan(): Promise<void>;
  dismissError(): void;

  setActiveTab(tab: SideTab): void;
  setSettingsOpen(open: boolean): void;
  saveSettings(patch: Partial<AppSettings>): void;
  runTranscribe(): Promise<void>;
  runProofread(): Promise<void>;
  toggleFix(id:number,start:number): void;
  runReview(): Promise<void>;
  toggleSegmentDropped(id: number): void;
  setCandidatesDropped(ids: number[], dropped: boolean): void;
  playSegment(id: number, splice?: boolean): void;
}

let originalSession: SessionPayload | null = null;

function stageSession(source: SessionPayload, plan: CutPlan | null | undefined): SessionPayload {
  const stage = plan?.confirmedStage;
  if (!stage || !plan) return source;
  const duration = plan.input.durationSec;
  const frames = Math.ceil(duration / source.hopSec);
  const rmsDb = new Float32Array(frames);
  const peaks = new Float32Array(frames * 2);
  let frame = 0, offset = 0;
  for (const [start,end] of stage.sourceKeep) {
    const limit = offset + end - start;
    while (frame < frames && frame * source.hopSec < limit) {
      const index = Math.min(source.rmsDb.length - 1, Math.round((start + frame * source.hopSec - offset) / source.hopSec));
      rmsDb[frame] = source.rmsDb[index];
      peaks[2*frame] = source.peaks[2*index];
      peaks[2*frame+1] = source.peaks[2*index+1];
      frame++;
    }
    offset = limit;
  }
  return {...source, media:{...source.media,durationSec:duration}, analysisDurationSec:duration, rmsDb, peaks};
}

function playStage(ranges: CutPlan["keepSegments"], callbacks: import("./audio/PreviewEngine").PlayCallbacks) {
  const keep = useStore.getState().plan?.confirmedStage?.sourceKeep;
  if (!keep) return engine.play(ranges, callbacks);
  engine.play(mapStageRanges(keep,ranges), {...callbacks, onTime: t => callbacks.onTime?.(outputTime(keep,t))});
}

function analysisOf(session: SessionPayload): AudioAnalysis {
  return {
    sampleRate: session.sampleRate,
    hopSec: session.hopSec,
    windowSec: session.windowSec,
    rmsDb: session.rmsDb,
    peaks: session.peaks,
    durationSec: session.analysisDurationSec,
  };
}

let recomputeTimer: ReturnType<typeof setTimeout> | null = null;

export function flushCutParams() {
  if(!recomputeTimer) return;
  clearTimeout(recomputeTimer);
  recomputeTimer=null;
  useStore.getState().recompute();
}

// A later analysis on the same instance supersedes an earlier response.
const analysisTickets=new Map<string,symbol>();
function startAnalysis(plan:CutPlan) {
  const clip=selectedClip(),ticket=Symbol();
  if(clip) analysisTickets.set(clip.id,ticket);
  return (next:CutPlan)=>{
    if(!clip || analysisTickets.get(clip.id)!==ticket)return;
    const target=project.getState().clips.find(c=>c.id===clip.id);
    if(target?.plan!==plan)return;
    if(project.getState().selected===clip.id && useStore.getState().plan===plan)
      useStore.setState({plan:next});
    else updateClip(clip.id,{plan:next});
  };
}

export const useStore = create<RoughcutState>((set, get) => ({
  compactRequest: 0,
  session: null,
  videoUrl: null,
  proxyUrl: null,
  pendingVideoUrl: null,
  proxyProgress: null,
  thumbs: null,
  loading: null,
  error: null,
  params: { ...DEFAULT_PARAMS },
  presenterOpen: false, manualMode: false, selection: null,
  plan: null,
  selectedCutId: null,
  selectedSegmentId: null,
  playhead: 0,
  playMode: "idle",
  exportState: { open: false, running: false, ratio: 0, done: null, error: null },
  activeTab: "params",
  settings: loadSettings(),
  settingsOpen: false,
  asrBusy: null,
  asrProgress: 0,
  asrError: null,

  async switchRoughStage(target) {
    flushCutParams();
    const {plan,session,history,loading,asrBusy}=get();
    if(!plan || !session || !history || loading || asrBusy) return false;
    get().stopPlayback();
    const original=plan.confirmedStage?.original??plan.input.path;
    set({loading:target===undefined?"正在保存粗剪阶段…":"正在恢复阶段…"});
    try {
      const next=target===undefined?await window.roughcut.confirmStage(plan,history.revision):
        await window.roughcut.stages(original,history.revision,plan,target);
      if(!next.plan) throw Error("阶段缺少剪辑计划");
      if (get().session !== session || !originalSession) return false;
      const clip=selectedClip();
      if (clip) {
        const layout = clip.layout;
        updateClip(clip.id,{plan:next.plan,history:next,...(layout && !layout.sourceCoordinates
          ? {layout:{...layout,keep:sourceKeeps(plan,layout.keep),sourceCoordinates:true}} : {})});
      }
      set({session:stageSession(originalSession,next.plan), plan:next.plan, history:next,
        params:next.plan.params, loading:null, playhead:0, selectedCutId:null, selection:null});
      return true;
    } catch(error) {set({loading:null,error:String(error)});return false;}
  },

  async saveCutStage(group) {
    if(group==="pause") return get().switchRoughStage();
    if (recomputeTimer) { clearTimeout(recomputeTimer); recomputeTimer = null; get().recompute(); }
    const {plan,session,history,asrBusy,loading} = get();
    if (!plan || !session || !history || asrBusy || loading) return false;
    get().stopPlayback();
    set({loading:"正在保存阶段…"});
    try {
      const next = await window.roughcut.stages(plan.confirmedStage?.original??session.media.path,history.revision,plan,undefined,"语义修剪",group);
      if (get().session !== session) return false;
      set({history:next,loading:null,selectedCutId:null,selection:null});
      return true;
    } catch (e) {
      if (get().session === session) set({loading:null,error:String(e)});
      return false;
    }
  },

  setStageChoices(kind,ids,enabled) {
    const {plan,asrBusy,loading} = get();
    if (!plan || loading || asrBusy) return;
    const selected = new Set(ids);
    let next;
    if (kind === "segment" && plan.transcript) {
      const segments = plan.transcript.segments.map(row => selected.has(row.id) && !row.timingUnavailable
        ? {...row,dropped:enabled,restoredByUser:!enabled} : row);
      next = withTranscript(plan,{...plan.transcript,segments});
    } else {
      next = normalizePlan({...plan,cuts:plan.cuts.map(c => c.kind === kind && selected.has(c.id)
        ? {...c,enabled} : c)});
    }
    if (!selectedClip() && !next.keepSegments.length) {set({error:"至少保留一段成片"});return;}
    get().stopPlayback();
    set({plan:next,selectedCutId:null});
  },

  async importVideo() {
    const path = await window.roughcut.selectVideo();
    if (path) await get().openPath(path);
  },

  async openPath(path) {
    const name = path.split(/[\\/]/).pop() ?? path;
    set({ loading: `正在分析 ${name} …`, error: null });
    if(recomputeTimer){clearTimeout(recomputeTimer);recomputeTimer=null;}
    originalSession = null;
    engine.unload();
    try {
      const clip=selectedClip();
      const history=await window.roughcut.stages(path);
      const restored=clip?.plan??history.plan;
      originalSession = await window.roughcut.openVideo(restored?.confirmedStage?.original ?? path);
      const session = stageSession(originalSession,restored);
      // If the main process deemed the codec unplayable, probe whether this
      // machine can hardware-decode it (HEVC on Windows commonly works) and
      // use the original file directly instead of waiting for the proxy.
      let videoUrl = session.videoUrl;
      if (!videoUrl && session.originalVideoUrl && probeDirectPlayback(session.media.video?.codec)) {
        videoUrl = session.originalVideoUrl;
      }
      set({
        session,
        presenterOpen: false, manualMode: false, selection: null,
        plan: null, history: undefined,
        asrBusy: null, asrError: null, asrProgress: 0,
        videoUrl,
        proxyUrl: null,
        pendingVideoUrl: null,
        proxyProgress: session.proxyPending ? 0 : null,
        thumbs: null,
        playhead: 0,
        selectedCutId: null,
        playMode: "idle",
      });
      // Analyze immediately with current params: instant feedback on import.
      if (!restored) get().recompute();
      if (get().session !== session) return;
      set({history,...(restored ? {plan:restored,params:restored.params} : {})});
      set({ loading: `正在准备试听音频 …` });
      await engine.load(session.previewWav);
      set({ loading: null });
    } catch (err) {
      set({
        loading: null,
        error: err instanceof Error ? err.message : String(err),
        session: null,
        presenterOpen: false, manualMode: false, selection: null,
  plan: null,
      });
    }
  },

  setParam(key, value) {
    set((s) => ({ params: { ...s.params, [key]: value } }));
    if (recomputeTimer) clearTimeout(recomputeTimer);
    recomputeTimer = setTimeout(() => { recomputeTimer = null; get().recompute(); }, 250);
  },

  recompute() {
    const { session, params } = get();
    if (!session) return;
    // ASR rows keep their source times while waveform parameters change.
    const transcript = get().plan?.transcript;
    let plan = buildPlan(
      session.media,
      analysisOf(session),
      params,
      "roughcut-gui@0.2.0",
      transcript,
    );
    const previous = get().plan;
    if (previous) {
      const cuts = plan.cuts.map(c => {
        const old = previous.cuts.find(o => o.kind === c.kind && o.pause[0] === c.pause[0] && o.pause[1] === c.pause[1]);
        return old ? {...c,enabled:old.enabled} : c;
      });
      plan = normalizePlan({...plan,confirmedStage:previous.confirmedStage,sourceRange:previous.sourceRange,cuts:[...cuts,...manualCuts(previous)]});
    }
    const selected = get().selectedCutId;
    set({
      plan,
      selectedCutId: selected !== null && plan.cuts.some((c) => c.id === selected) ? selected : null,
    });
  },

  commitSelection() {
    const {plan,selection} = get();
    if (!plan || !selection || selection.confirm) return;
    get().stopPlayback();
    set({plan:addManualCut(plan,selection.start,selection.end,!!selectedClip()), selection:null});
  },

  undoManual() {
    const {plan} = get();
    const cut = plan && manualCuts(plan).filter(c => c.enabled).at(-1);
    if (!plan || !cut) return;
    get().stopPlayback();
    set({plan:withCutEnabled(plan,cut.id,false), selection:null});
  },

  auditionSelection() {
    const {plan,selection} = get();
    if (!plan || !selection) return;
    const {start,end} = selection;
    const before = plan.keepSegments.filter(([a]) => a < start).map(([a,b]) => [a,Math.min(start,b)]);
    const after = plan.keepSegments.filter(([,b]) => b > end).map(([a,b]) => [Math.max(a,end),b]);
    const ranges: [number,number][] = [];
    let left = 1.2;
    for (const [a,b] of before.reverse()) {
      if (left <= 0) break;
      const n = Math.min(left,b-a);
      ranges.unshift([b-n,b]); left -= n;
    }
    left = 1.2;
    for (const [a,b] of after) {
      if (left <= 0) break;
      const n = Math.min(left,b-a);
      ranges.push([a,a+n]); left -= n;
    }
    playStage(ranges, {onTime:t=>set({playhead:t}),onEnd:()=>get().settlePlayback()});
    set({playMode:"cut"});
  },

  toggleCut(id) {
    const { plan } = get();
    if (!plan) return;
    const cut = plan.cuts.find((c) => c.id === id);
    if (!cut) return;
    const updated = withCutEnabled(plan, id, !cut.enabled);
    if (!selectedClip() && !updated.keepSegments.length) { set({error:"至少保留一段成片"}); return; }
    get().stopPlayback();
    set({ plan: updated });
  },

  selectCut(id) {
    set({ selectedCutId: id });
    if (id !== null) {
      const cut = get().plan?.cuts.find((c) => c.id === id);
      if (cut) set({ playhead: Math.max(0, cut.remove[0] - 1.2) });
    }
  },

  seek(t) {
    set({ playhead: t });
    if (get().playMode !== "idle") {
      // Restart current playback style from the new position.
      const mode = get().playMode;
      if (mode === "compact") get().playCompact(t);
      else get().playRaw(t);
    }
  },

  playCompact(from) {
    const { plan, session } = get();
    if (!plan || !session) return;
    const start = from ?? get().playhead;
    const layout = loadLayout(plan);
    if (session.media.video && layout.mode === "circle" && layout.clips.length) {
      engine.stop();
      set(s => ({playhead:start,playMode:"compact",compactRequest:s.compactRequest+1}));
      return;
    }
    playStage(rangesFrom(plan.keepSegments, start), {
      onTime: (t) => set({ playhead: t }),
      onEnd: () => get().settlePlayback(),
    });
    set({ playMode: "compact" });
  },

  playCut(id) {
    const { plan } = get();
    if (!plan) return;
    const cut = plan.cuts.find((c) => c.id === id);
    if (!cut) return;
    set({ selectedCutId: id });
    const win: [number, number] = [cut.remove[0] - 1.2, cut.remove[1] + 1.2];
    const segments = cut.enabled
      ? plan.keepSegments
      : // For a disabled cut the window is contiguous source audio.
        ([[Math.max(0, win[0]), win[1]]] as [number, number][]);
    playStage(clipRanges(segments, win[0], win[1]), {
      onTime: (t) => set({ playhead: t }),
      onEnd: () => get().settlePlayback(),
    });
    set({ playMode: "cut" });
  },

  playRaw(from) {
    const { session } = get();
    if (!session) return;
    const start = from ?? get().playhead;
    playStage([[start, session.media.durationSec || session.analysisDurationSec]], {
      onTime: (t) => set({ playhead: t }),
      onEnd: () => get().settlePlayback(),
    });
    set({ playMode: "raw" });
  },

  stopPlayback() {
    engine.stop();
    get().settlePlayback();
  },

  settlePlayback() {
    set((s) => ({
      playMode: "idle",
      videoUrl: s.pendingVideoUrl ?? s.videoUrl,
      pendingVideoUrl: null,
    }));
  },

  jumpCut(direction) {
    const { plan, selectedCutId } = get();
    if (!plan || plan.cuts.length === 0) return;
    const ids = plan.cuts.map((c) => c.id);
    let next: number;
    if (selectedCutId === null) {
      next = direction === 1 ? ids[0] : ids[ids.length - 1];
    } else {
      const idx = ids.indexOf(selectedCutId);
      next = ids[Math.min(ids.length - 1, Math.max(0, idx + direction))];
    }
    get().selectCut(next);
    get().playCut(next);
  },

  proxyReady(url) {
    set((s) => {
      // Playback always prefers the short-GOP proxy (instant seeks). Switching
      // src mid-playback would glitch, so defer until playback stops.
      if (s.playMode !== "idle") {
        return { proxyUrl: url, proxyProgress: null, pendingVideoUrl: url };
      }
      return { proxyUrl: url, proxyProgress: null, videoUrl: url };
    });
  },

  setProxyProgress(ratio) {
    set({ proxyProgress: ratio });
  },

  async thumbsReady(payload) {
    const source=originalSession;
    const bitmaps = await Promise.all(
      payload.images.map((bytes) =>
        createImageBitmap(new Blob([bytes], { type: "image/jpeg" })),
      ),
    );
    if(originalSession!==source){bitmaps.forEach(b=>b.close());return;}
    set({ thumbs: { intervalSec: payload.intervalSec, bitmaps } });
  },

  videoFailed() {
    set((s) => {
      // Original-file playback failed (probe was wrong): fall back to the
      // proxy when it exists, else show the placeholder until proxy-ready.
      if (s.videoUrl && s.videoUrl === s.session?.originalVideoUrl) {
        return { videoUrl: s.proxyUrl };
      }
      return {};
    });
  },

  setExportState(patch) {
    set((s) => ({ exportState: { ...s.exportState, ...patch } }));
  },

  async runExport(opts) {
    const { plan } = get();
    if (!plan) return;
    get().stopPlayback();
    get().setExportState({ running: true, ratio: 0, done: null, error: null });
    const off = window.roughcut.onExportProgress((ratio) => get().setExportState({ ratio }));
    try {
      // Audio-only sources export a real audio file, never a video container.
      const audioOnly = !get().session?.media.video;
      const stripExt = (f: string) =>
        f.includes(".") ? f.slice(0, f.lastIndexOf(".")) : f;
      const result = audioOnly
        ? await window.roughcut.exportCut(plan, { audioOutput: opts.output })
        : await window.roughcut.exportCut(plan, {
            presenter: loadLayout(plan),
            captionImages: captureCaptions(plan),
            output: opts.output,
            audioOutput: opts.alsoAudio ? stripExt(opts.output) + ".wav" : undefined,
            crf: opts.crf,
            preset: opts.preset,
          });
      get().setExportState({
        running: false,
        ratio: 1,
        done: {
          output: result.output,
          audioOutput: result.audioOutput,
          reportPath: result.reportPath,
        },
      });
    } catch (err) {
      get().setExportState({
        running: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      off();
    }
  },

  async savePlan() {
    const { plan, session } = get();
    if (!plan || !session) return;
    const base = session.media.path.replace(/\.[^.]+$/, "");
    await window.roughcut.savePlan(plan, `${base}.roughcut.json`);
  },

  dismissError() {
    set({ error: null });
  },

  setActiveTab(tab) {
    set({ activeTab: tab });
  },

  setSettingsOpen(open) {
    set({ settingsOpen: open });
  },

  saveSettings(patch) {
    set((s) => {
      const settings = withReviewDefaults({ ...s.settings, ...patch });
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        // non-fatal
      }
      return { settings };
    });
  },

  async runTranscribe() {
    const { session, plan } = get();
    if (!session || !plan || get().asrBusy) return;
    const finish=startAnalysis(plan);
    set({ asrBusy: "transcribe", asrProgress: 0, asrError: null });
    try {
      const { settings } = get();
      const result = await window.roughcut.transcribe({
        duration: plan.stats.originalDuration,
        sourceKeep:plan.confirmedStage?.sourceKeep,
        whisperCli: settings.whisperCli || undefined,
        whisperModel: settings.whisperModel || undefined,
        language: settings.language || "auto",
      });
      const transcript: Transcript = {
        engine: result.engine,
        timingSource: "whisper",
        language: settings.language !== "auto" ? settings.language : undefined,
        reviewedBy: null,
        segments: result.segments,
      };
      const current = get();
      if (current.session === session && current.plan) set({ plan: withTranscript(current.plan, transcript), activeTab: "review" });
      else finish(withTranscript(plan,transcript));
      if (get().session === session) set({ asrBusy: null });
    } catch (err) {
      if (get().session === session) set({ asrBusy: null, asrError: err instanceof Error ? err.message : String(err) });
    }
  },

  async runProofread() {
    const {plan,session,asrBusy} = get();
    const transcript = plan?.transcript;
    if (!session || !transcript || asrBusy) return;
    const finish=startAnalysis(plan!);
    set({asrBusy:"proofread",asrError:null});
    try {
      const fixes = await window.roughcut.proofread(session.media.path,transcript.segments);
      const current = get().plan;

      const segments = transcript.segments.map(row=>({...row,captionFixes:fixes[row.id] ?? []}));
      if (get().session===session && current?.transcript===transcript) set({plan:{...current,transcript:{...transcript,proofread:true,segments}}});
      else finish({...plan!,transcript:{...transcript,proofread:true,segments}});
    } catch(e) { if (get().session===session) set({asrError:String(e)}); }
    finally { if (get().session===session) set({asrBusy:null}); }
  },
  toggleFix(id,start) {
    const {plan,asrBusy}=get();
    if (!plan?.transcript || asrBusy) return;
    const segments=plan.transcript.segments.map(row=>row.id!==id ? row : {...row,
      captionFixes:row.captionFixes?.map(f=>f.start!==start ? f : {...f,accepted:!f.accepted})});
    set({plan:{...plan,transcript:{...plan.transcript,segments}}});
  },
  async runReview() {
    const { plan, settings, session } = get();
    if (get().asrBusy) return;
    const transcript = plan?.transcript;
    if (!plan || !transcript) return;
    if (!transcript.proofread) return;
    const withText = transcript.segments.filter(s=>s.text).map(s=>({...s,text:captionText(s)}));
    if (withText.length === 0) {
      set({ asrError: "没有可审查的转录文本" });
      return;
    }
    const finish=startAnalysis(plan);
    set({ asrBusy: "review", asrError: null, reviewProgress: undefined });
    const requestId = crypto.randomUUID();
    const unsubscribe = window.roughcut.onReviewProgress((id, stage, done, total) => {
      if (id === requestId && get().session === session) set({ reviewProgress: { stage, done, total, since: Date.now() } });
    });
    try {
      const llm = llmConfigOf(settings);
      if (!llm) throw new Error("请先在设置中选择语义分析模型");
      const verdicts = await window.roughcut.llmReviewRun(withText, llm, plan, {
        binary: settings.whisperCli || undefined, model: settings.whisperModel || undefined, language: settings.language || "auto",
      }, requestId);
      const byId = new Map(verdicts.map(v => [v.id,v]));
      const reviewed: Transcript = {
        ...transcript,
        reviewedBy: llm === "codex" ? "codex" : llm?.model ?? "similarity-rule",
        segments: transcript.segments.map(s => {
          const decision = byId.get(s.id);
          const autoCut = decision?.verdict === "drop" && !s.restoredByUser && !s.timingUnavailable;
          return { ...s, ...decision, dropped: s.dropped || autoCut };
        }),
      };
      const current = get().plan;
      if (current === plan) set({ plan: withTranscript(current, reviewed) });
      else if(get().session!==session) finish(withTranscript(plan,reviewed));
      else if (get().session === session) set({ asrError: "剪辑计划已变化，请重新分析。" });
      if (get().session === session) set({ asrBusy: null });
    } catch (err) {
      if (get().session === session) set({ asrBusy: null, asrError: String(err instanceof Error ? err.message : err).replace(/^.*?asr:llm-review.*?Error: /, "") });
    } finally { unsubscribe(); }
  },

  toggleSegmentDropped(id) {
    const { plan } = get();
    if (!plan?.transcript) return;
    const seg = plan.transcript.segments.find((s) => s.id === id);
    if (!seg) return;
    set({ plan: withTranscript(plan, {
      ...plan.transcript,
      segments: plan.transcript.segments.map(row => row.id === id
        ? { ...row, dropped: !row.dropped, restoredByUser: row.dropped } : row),
    }) });
  },

  setCandidatesDropped(ids, dropped) {
    const {plan, asrBusy} = get();
    if (!plan?.transcript?.reviewedBy || asrBusy) return;
    const selected = new Set(ids);
    const segments = plan.transcript.segments.map(row => selected.has(row.id) && row.dropped !== dropped
      ? {...row, dropped, restoredByUser: !dropped} : row);
    set({plan: withTranscript(plan, {...plan.transcript, segments})});
  },

  playSegment(id, splice = false) {
    const { plan } = get();
    const seg = plan?.transcript?.segments.find((s) => s.id === id);
    if (!seg) return;
    if (seg.timingUnavailable) { set({ selectedSegmentId: id }); return; }
    set({ selectedSegmentId: id, playhead: Math.max(0, seg.start - 0.15) });
    const duration = plan!.stats.originalDuration;
    const ranges: [number, number][] = splice
      ? clipRanges(withSegmentDropped(plan!, id, true).keepSegments, seg.start - 1.2, seg.end + 1.2)
      : [[Math.max(0, seg.start - 0.15), Math.min(duration, seg.end + 0.15)]];
    playStage(ranges.filter(([a,b]) => b > a), {
      onTime: (t) => set({ playhead: t }),
      onEnd: () => get().settlePlayback(),
    });
    set({ playMode: "cut" });
  },
}));

useStore.subscribe((state,prev)=>{
 const id=project.getState().selected;
 if(id && state.plan && !state.loading && (state.plan!==prev.plan || state.history!==prev.history || prev.loading)) updateClip(id,{plan:state.plan,history:state.history});
});
