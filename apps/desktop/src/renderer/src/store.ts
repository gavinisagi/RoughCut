import {backgroundTail} from "./background-tail";
import {clipDuration,clipEnd} from "@roughcut/core/pure";
import {rippleBackgroundVideo} from "./recording-links";
import {originalParts} from "@roughcut/core/pure";
import {clipEnvelopes,trackParts,envelopes} from "./seams";
import {adviceFor,setAdvice,clearPins,pinParam,pinned,previewRough,roughDraft} from "./rough-draft";
import { outputTime } from "./stage-time";
import {project,selectedClip,updateClip} from "./project";
import {captureCaptions} from "./components/caption-render";
import { loadLayout } from "./presenter-storage";
import { create } from "zustand";
import {
  adaptiveDraft,uncutPlan,mapStageRanges, captionText,
  DEFAULT_PARAMS, addManualCut, manualCuts, normalizePlan,
  recomputeInstance, recheckPauses, stageAnalysis,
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

import {recordEdit} from "./timeline-history";

export function recordLinkedPlans(edits:{id:string;before:CutPlan;after:CutPlan}[]){
  if(!project.getState().recordingLinks?.length||!edits.length)return;
  recordEdit({
    valid:redo=>edits.every(e=>project.getState().clips.find(c=>c.id===e.id)?.plan===(redo?e.before:e.after)),
    apply:redo=>{
      for(const e of edits){
        const plan=redo?e.after:e.before;
        if(selectedClip()?.id===e.id)useStore.setState({plan,params:plan.params});
        else updateClip(e.id,{plan});
      }
    }
  });
}
function recordLinkedChoice(before:CutPlan,after:CutPlan){
  const clip=selectedClip();
  if(clip&&JSON.stringify(before.keepSegments)!==JSON.stringify(after.keepSegments))
    recordLinkedPlans([{id:clip.id,before,after}]);
}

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

import {modelHealth} from "./model-health";

export function llmConfigOf(s: AppSettings): LlmConfig | "codex" | null {
  const health=modelHealth.getState();
  if(s.reviewProvider==="http" && s.llmKey.trim() && health.http.status==="ok")return httpReviewConfig(s);
  if(health.codex.status==="ok")return "codex";
  if(s.llmKey.trim() && health.http.status==="ok")return httpReviewConfig(s);
  return null;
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
  installedClipId?: string;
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
  tabRequest:number;
  activeTab: SideTab;
  settings: AppSettings;
  settingsOpen: boolean;
  asrBusy: "transcribe" | "proofread" | "review" | null;
  asrProgress: number;
  reviewProgress?: {stage: string; done: number; total: number; since: number};
  asrError: string | null;

  history?: Awaited<ReturnType<Window["roughcut"]["stages"]>>;
  switchRoughStage(target?:number,syncBackground?:boolean): Promise<boolean>;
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
  playCut(id: number,preview?:CutPlan): void;
  playRaw(from?: number): void;
  stopPlayback(): void;
  /** Return to idle, applying any proxy that arrived mid-playback. */
  settlePlayback(): void;
  finishCompact(): void;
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
  runTranscribe(signal?: AbortSignal): Promise<void>;
  runProofread(signal?: AbortSignal): Promise<void>;
  acceptCaptionFixes(ids:number[]): void;
  toggleFix(id:number,start:number): void;
  runReview(signal?: AbortSignal): Promise<void>;
  toggleSegmentDropped(id: number): void;
  setCandidatesDropped(ids: number[], dropped: boolean): void;
  playSegment(id: number, splice?: boolean): void;
}

let originalSession: SessionPayload | null = null;

type PreparedSource={session:SessionPayload;buffer:AudioBuffer};
export const preparingMedia=create<{paths:Set<string>}>(()=>({paths:new Set()}));
const pendingMedia=new Map<string,number>();
const sources=new WeakMap<SessionPayload["media"],Promise<PreparedSource>>();
export function prepareSource(media:SessionPayload["media"]){
  const cached=sources.get(media);if(cached)return cached;
  pendingMedia.set(media.path,(pendingMedia.get(media.path)??0)+1);
  preparingMedia.setState({paths:new Set(pendingMedia.keys())});
  const pending=window.roughcut.openVideo(media.path,true).then(async session=>({session,buffer:await engine.prepare(session.previewWav)}));
  sources.set(media,pending);
  pending.catch(()=>sources.delete(media)).finally(()=>{
    const count=(pendingMedia.get(media.path)??1)-1;
    if(count)pendingMedia.set(media.path,count);else pendingMedia.delete(media.path);
    preparingMedia.setState({paths:new Set(pendingMedia.keys())});
  });
  return pending;
}
let activeMedia:SessionPayload["media"]|undefined;
let openTicket=0;
let playbackGeneration=0;
const thumbCache=new WeakMap<SessionPayload,Thumbs>();
const checkedHistories=new WeakMap<SessionPayload["media"],Set<string>>();
export function cancelSourceSwitch(){openTicket++;}


const stageCache=new WeakMap<SessionPayload,WeakMap<NonNullable<CutPlan["confirmedStage"]>,SessionPayload>>();
function stageSession(source: SessionPayload, plan: CutPlan | null | undefined): SessionPayload {
  const stage = plan?.confirmedStage;
  if (!stage || !plan) return source;
  const cache=stageCache.get(source)??new WeakMap();
  const cached=cache.get(stage);if(cached)return cached;
  const duration = plan.input.durationSec;
  const {rmsDb,peaks}=stageAnalysis(analysisOf(source),duration,stage.sourceKeep);
  const session={...source, media:{...source.media,durationSec:duration}, analysisDurationSec:duration, rmsDb, peaks};
  cache.set(stage,session);stageCache.set(source,cache);return session;
}

function playStage(ranges: CutPlan["keepSegments"], callbacks: import("./audio/PreviewEngine").PlayCallbacks) {
  const keep = useStore.getState().plan?.confirmedStage?.sourceKeep;
  const p=project.getState();
  if(p.smoothSeams && useStore.getState().playMode==="compact"){
    const parts=trackParts(p),curves=envelopes(parts,true);
    callbacks={...callbacks,curves:parts.flatMap((part,i)=>part.clip===p.selected?[{a:part.a,b:part.b,curve:curves[i]}]:[])};
  }
  const clip=selectedClip();
  if(clip?.plan&&clip.speeds?.length&&useStore.getState().playMode!=="raw"){
    const parts=originalParts(clip.plan,ranges,clip.speeds);
    return engine.play(parts.map(p=>[p.start,p.end]),{...callbacks,rates:parts.map(p=>p.rate),
      onTime:t=>callbacks.onTime?.(keep?outputTime(keep,t):t)});
  }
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

// A late response cannot overwrite a slider edit, a different source, or a newer draft.
export async function suggestRough(signal:AbortSignal,reset=false){
  flushCutParams();
  const {plan,session,params,installedClipId}=useStore.getState();
  if(!plan||!session||plan.confirmedStage||plan.transcript)return "unavailable";
  const previous=roughDraft(plan);
  const advice=await window.roughcut.pauseAdvice(session.media.path,plan.sourceRange);
  signal.throwIfAborted();
  const current=useStore.getState();
  if(current.session!==session||current.plan!==plan||current.params!==params||
     current.installedClipId!==installedClipId||selectedClip()?.plan!==plan||
     previous!==roughDraft(plan)||current.loading)throw Error("片段已变化，请重新分析");
  setAdvice(plan,advice);
  if(advice.reason!=="ready")return advice.reason;
  if(reset)clearPins(plan);
  const draft=adaptiveDraft(plan,analysisOf(session),advice,pinned(plan),previous??plan);
  useStore.setState({params:{...advice.params,...pinned(plan)}});
  if(!draft)return "conflict";
  previewRough(plan,draft);
  return advice.uncertain?"partial":"ready";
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
  tabRequest:0,activeTab: "params",
  settings: loadSettings(),
  settingsOpen: false,
  asrBusy: null,
  asrProgress: 0,
  asrError: null,

  async switchRoughStage(target,syncBackground) {
    flushCutParams();
    const {plan,session,history,loading,asrBusy}=get();
    if(!plan || !session || !history || loading || asrBusy) return false;
    get().stopPlayback();
    const original=plan.confirmedStage?.original??plan.input.path;
    set({loading:target===undefined?"正在保存粗剪阶段…":"正在恢复阶段…"});
    try {
      const next=target===undefined?await window.roughcut.confirmStage(roughDraft(plan)??plan,history.revision,selectedClip()?.id,plan):
        await window.roughcut.stages(original,history.revision,plan,target,undefined,undefined,selectedClip()?.id);
      if(!next.plan) throw Error("阶段缺少剪辑计划");
      if (get().session !== session || !originalSession) return false;
      const clip=selectedClip();
      const before=project.getState();
      if(clip&&syncBackground){
        const clips=before.clips.map(c=>c.id===clip.id?{...c,plan:next.plan!,history:next}:c);
        const track=rippleBackgroundVideo(before,clips);
        project.setState({clips,...track});
        recordEdit({
          valid:redo=>project.getState().clips.find(c=>c.id===clip.id)?.history?.head===(redo?history.head:next.head),
          apply:async redo=>{
            if(selectedClip()?.id!==clip.id)await (await import("./project-actions")).selectClip(clip.id);
            const snapshot=redo?track:before;
            if(!await get().switchRoughStage(redo?next.head:history.head))throw Error("无法恢复剪辑阶段");
            project.setState({backgrounds:snapshot.backgrounds,recordingLinks:snapshot.recordingLinks});
          }
        });
      }else if(clip) updateClip(clip.id,{plan:next.plan,history:next});
      set({session:stageSession(originalSession,next.plan), plan:next.plan, history:next,
        params:next.plan.params, loading:null, playhead:0, selectedCutId:null, selection:null});
      if(!syncBackground&&target===undefined&&clip&&project.getState().recordingLinks?.length){
        const parent=next.stages.find(stage=>stage.id===next.head)?.parent;
        if(parent)recordEdit({valid:redo=>selectedClip()?.id===clip.id&&get().history?.head===(redo?parent:next.head),
          apply:async redo=>{if(!await get().switchRoughStage(redo?next.head:parent))throw Error("无法恢复剪辑阶段");}});
      }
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
      const next = await window.roughcut.stages(plan.confirmedStage?.original??session.media.path,history.revision,plan,undefined,"语义修剪",group,selectedClip()?.id);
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
    recordLinkedChoice(plan,next);
  },

  async importVideo() {
    const path = await window.roughcut.selectVideo();
    if (path) await get().openPath(path);
  },

  async openPath(path) {
    const name = path.split(/[\\/]/).pop() ?? path;
    const ticket=++openTicket;
    const clip=selectedClip();
    const media=project.getState().assets.find(a=>a.id===clip?.asset)?.media;
    const same=!!media && activeMedia===media && !!originalSession;
    if(!same)activeMedia=undefined;
    if(!get().session||(!same && (!media||!sources.has(media)||preparingMedia.getState().paths.has(path))))set({loading:`正在准备 ${name} …`,error:null});
    if(recomputeTimer){clearTimeout(recomputeTimer);recomputeTimer=null;}
    try {
      const checked=media&&checkedHistories.get(media);
      const history=clip?.history&&checked?.has(clip.id)?clip.history:await window.roughcut.stages(path,undefined,undefined,undefined,undefined,undefined,clip?.id,!!clip?.history?.revision);
      if(media&&clip){const ids=checked??new Set<string>();ids.add(clip.id);checkedHistories.set(media,ids);}
      let activation:Awaited<ReturnType<Window["roughcut"]["activateSource"]>>=null;
      if(ticket!==openTicket)return;
      const restored=clip?.plan??history.plan;
      if(!same || !originalSession){
        let source:PreparedSource;
        if(media){
          source=await prepareSource(media);
          if(ticket!==openTicket)return;
          activation=await window.roughcut.activateSource(path,!thumbCache.has(source.session));
          if(!activation){
            sources.delete(media);source=await prepareSource(media);
            if(ticket!==openTicket)return;
            activation=await window.roughcut.activateSource(path,true);
            if(!activation)throw Error("素材发生变化，请重新定位");
          }
        }else{
          const session=await window.roughcut.openVideo(path);
          source={session,buffer:await engine.prepare(session.previewWav)};
        }
        if(ticket!==openTicket)return;
        originalSession=source.session;activeMedia=media;engine.useBuffer(source.buffer);
      }
      const session = stageSession(originalSession!,restored);
      // If the main process deemed the codec unplayable, probe whether this
      // machine can hardware-decode it (HEVC on Windows commonly works) and
      // use the original file directly instead of waiting for the proxy.
      let videoUrl = session.videoUrl;
      if (!videoUrl && session.originalVideoUrl && probeDirectPlayback(session.media.video?.codec)) {
        videoUrl = session.originalVideoUrl;
      }
      set({
        installedClipId:clip?.id,
        session,
        presenterOpen: false, manualMode: false, selection: null,
        plan:restored??null,history,loading:null,error:null,
        ...(restored?{params:{...(roughDraft(restored)??restored).params,...pinned(restored)}}:{}),
        selectedSegmentId:null,
        asrBusy: null, asrError: null, asrProgress: 0,
        videoUrl:same?get().videoUrl:activation?.proxy??videoUrl,
        proxyUrl:same?get().proxyUrl:activation?.proxy??null,
        pendingVideoUrl: null,
        proxyProgress:same?get().proxyProgress:session.proxyPending&&!activation?.proxy?0:null,
        thumbs:same?get().thumbs:thumbCache.get(originalSession!)??null,
        playhead:restored?.keepSegments[0]?.[0]??0,
        selectedCutId: null,
        playMode: "idle",
      });
      if(activation?.thumbs)void get().thumbsReady(activation.thumbs);
      if (!restored) set({plan:uncutPlan(session.media,get().params)});

    } catch (err) {
      if(ticket!==openTicket)return;
      set({
        loading: null,
        error: err instanceof Error ? err.message : String(err),
        session: null, installedClipId:undefined,
        presenterOpen: false, manualMode: false, selection: null,
  plan: null,
      });
    }
  },

  setParam(key, value) {
    const base=get().plan;
    if(base)pinParam(base,key,value);
    set((s) => ({ params: { ...s.params, [key]: value } }));
    if(!roughDraft(base)&&adviceFor(base)?.reason!=="ready")return;
    if (recomputeTimer) clearTimeout(recomputeTimer);
    recomputeTimer = setTimeout(() => { recomputeTimer = null; get().recompute(); }, 250);
  },

  recompute() {
    const { session, params } = get();
    if (!session) return;
    // ASR rows keep their source times while waveform parameters change.
    const base=get().plan;
    const advice=adviceFor(base);
    if(base&&advice?.reason==="ready"){
      const next=adaptiveDraft(base,analysisOf(session),advice,pinned(base),roughDraft(base)??base);
      if(next)previewRough(base,next);
      return;
    }
    const plan = base?.confirmedStage&&originalSession
      ? recheckPauses(base,params,analysisOf(session),analysisOf(originalSession),originalSession.voice)
      : recomputeInstance(session.media, analysisOf(session), params, base);
    if(base){previewRough(base,plan);return;}
    const committed = normalizePlan({...plan, cuts: plan.cuts.filter(c => c.kind !== "pause")});

    set({plan: committed, selectedCutId: null});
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
    backgroundTail.setState({time:null,playing:false});
    playbackGeneration++;
    set({ playhead: t });
    if (get().playMode !== "idle") {
      // Restart current playback style from the new position.
      const mode = get().playMode;
      if (mode === "compact") get().playCompact(t);
      else get().playRaw(t);
    }
  },

  playCompact(from) {
    const tail=backgroundTail.getState();
    if(tail.time!==null){backgroundTail.setState({playing:!tail.playing});return;}
    const { plan, session } = get();
    if (!plan || !session) return;
    const start = from ?? get().playhead;
    set({ playMode: "compact" });
    playStage(rangesFrom(plan.keepSegments, start), {
      onTime: (t) => set({ playhead: t }),
      onEnd: () => get().finishCompact(),
    });
  },

  playCut(id,preview) {
    const plan=preview??get().plan;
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
    backgroundTail.setState({playing:false});
    playbackGeneration++;
    engine.stop();
    get().settlePlayback();
  },

  finishCompact() {
    const p=project.getState(),index=p.clips.findIndex(c=>c.id===p.selected);
    const next=index>=0?p.clips.slice(index+1).find(c=>c.plan?.keepSegments.length):undefined;
    get().settlePlayback();
    if(!next){
      const end=p.clips.reduce((sum,c)=>sum+clipDuration(c),0);
      if(p.backgrounds.some(b=>!b.disabled&&clipEnd(b)>end))backgroundTail.setState({time:end,playing:true});
      return;
    }
    const asset=p.assets.find(a=>a.id===next.asset);
    if(!asset||asset.missing){set({error:"无法继续播放，请重新定位素材："+(asset?.media.path??next.asset)});return;}
    set({playMode:"compact"});
    flushCutParams();
    project.setState({selected:next.id});
    const token=++playbackGeneration;
    void get().openPath(asset.media.path).then(()=>{
      if(token===playbackGeneration && selectedClip()?.id===next.id && !get().error)
        get().playCompact(next.plan!.keepSegments[0][0]);
    });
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
    const thumbs={intervalSec:payload.intervalSec,bitmaps};
    if(source)thumbCache.set(source,thumbs);
    set({thumbs});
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
      const seamCurves=await clipEnvelopes(selectedClip()?.id);
      const result = audioOnly
        ? await window.roughcut.exportCut(plan, { seamCurves,audioOutput: opts.output })
        : await window.roughcut.exportCut(plan, {
            speeds:selectedClip()?.speeds,seamCurves,presenter: loadLayout(plan),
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
    set(s=>({activeTab:tab,tabRequest:s.tabRequest+1}));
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

  async runTranscribe(signal) {
    const { session, plan } = get();
    if (!session || !plan || get().asrBusy) return;
    const owner=selectedClip()?.id;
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
      if(signal?.aborted)return;
      const transcript: Transcript = {
        engine: result.engine,
        timingSource: "whisper",
        language: settings.language !== "auto" ? settings.language : undefined,
        reviewedBy: null,
        segments: result.segments,
      };
      function refresh(plan:CutPlan) {
        if (!plan.transcript) return withTranscript(plan,transcript);
        // Existing segment removals must survive even when Whisper renumbers rows.
        let id=Math.min(0,...manualCuts(plan).map(c=>c.id));
        const cuts=plan.cuts.map(c=>c.kind==="segment"
          ? {...c,id:--id,kind:"manual" as const,segmentIds:undefined} : c);
        const old=plan.transcript;
        const clip=project.getState().clips.find(c=>c.id===owner);
        const protectedIds=new Set(Object.keys(old.cueEdits??{}).map(k=>Number(k.split("/")[0])));
        for(const r of project.getState().captionChanges?.removed??[])
          if(r.clip===(clip?.captionOrigin??owner))protectedIds.add(r.id);
        const protectedRows=old.segments.filter(r=>protectedIds.has(r.id));
        let nextId=Math.max(0,...old.segments.map(r=>r.id),...transcript.segments.map(r=>r.id));
        const fresh=transcript.segments.filter(r=>!protectedRows.some(p=>p.start<r.end && p.end>r.start))
          .map(r=>protectedIds.has(r.id)?{...r,id:++nextId}:r);
        return withTranscript({...plan,cuts},{...transcript,cueEdits:old.cueEdits,
          segments:[...fresh,...protectedRows.map(r=>({...r,dropped:false}))].sort((a,b)=>a.start-b.start)});
      }
      const current = get();
      if (current.session === session && selectedClip()?.id===owner && current.plan) set({ plan: refresh(current.plan), activeTab: "review" });
      else finish(refresh(plan));
      if (!signal?.aborted && get().session === session && selectedClip()?.id===owner) set({ asrBusy: null });
    } catch (err) {
      if (!signal?.aborted && get().session === session && selectedClip()?.id===owner) set({ asrBusy: null, asrError: err instanceof Error ? err.message : String(err) });
    }
  },

  async runProofread(signal) {
    const {plan,session,asrBusy} = get();
    const transcript = plan?.transcript;
    if (!session || !transcript || asrBusy) return;
    const owner=selectedClip()?.id;
    const finish=startAnalysis(plan!);
    set({asrBusy:"proofread",asrError:null});
    try {
      const retained=transcript.segments.filter(row=>!row.dropped && plan!.keepSegments.some(([a,b])=>row.start<b && row.end>a));
      const response=await window.roughcut.proofread(session.media.path,retained);
      if(signal?.aborted)return;
      const fixes=response.fixes;
      const boundaries=response.boundaries.filter(m=>{
        const i=transcript.segments.findIndex(r=>r.id===m.previous),left=transcript.segments[i],right=transcript.segments[i+1];
        return left && right?.id===m.next && plan!.keepSegments.some(([a,b])=>a<=left.start && right.end<=b);
      });
      const current = get().plan;

      const segments = transcript.segments.map(row=>({...row,captionFixes:fixes[row.id] ?? []}));
      if (!signal?.aborted && get().session===session && selectedClip()?.id===owner && current?.transcript===transcript) set({plan:{...current,transcript:{...transcript,proofread:true,segments,boundaries}}});
      else finish({...plan!,transcript:{...transcript,proofread:true,segments,boundaries}});
    } catch(e) { if (!signal?.aborted && get().session===session && selectedClip()?.id===owner) set({asrError:String(e)}); }
    finally { if (!signal?.aborted && get().session===session && selectedClip()?.id===owner) set({asrBusy:null}); }
  },
  acceptCaptionFixes(ids) {
    const {plan, asrBusy} = get();
    if (!plan?.transcript || asrBusy) return;
    const selected = new Set(ids);
    const segments = plan.transcript.segments.map(row => selected.has(row.id) && row.captionFixes
      ? {...row, captionFixes: row.captionFixes.map(f => f.accepted || f.skippedByUser ? f : {...f, accepted:true})}
      : row);
    set({plan:{...plan, transcript:{...plan.transcript, segments}}});
  },
  toggleFix(id,start) {
    const {plan,asrBusy}=get();
    if (!plan?.transcript || asrBusy) return;
    const segments=plan.transcript.segments.map(row=>row.id!==id ? row : {...row,
      captionFixes:row.captionFixes?.map(f=>f.start!==start ? f : {...f,accepted:!f.accepted,skippedByUser:f.accepted})});
    set({plan:{...plan,transcript:{...plan.transcript,segments}}});
  },
  async runReview(signal) {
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
    const owner=selectedClip()?.id;
    const finish=startAnalysis(plan);
    set({ asrBusy: "review", asrError: null, reviewProgress: undefined });
    const requestId = crypto.randomUUID();
    const unsubscribe = window.roughcut.onReviewProgress((id, stage, done, total) => {
      if (!signal?.aborted && id === requestId && get().session === session && selectedClip()?.id===owner) set({ reviewProgress: { stage, done, total, since: Date.now() } });
    });
    try {
      const llm = llmConfigOf(settings);
      if (!llm) throw new Error("请先在设置中选择语义分析模型");
      const verdicts = await window.roughcut.llmReviewRun(withText, llm, plan, {
        binary: settings.whisperCli || undefined, model: settings.whisperModel || undefined, language: settings.language || "auto",
      }, requestId);
      if(signal?.aborted)return;
      const byId = new Map(verdicts.map(v => [v.id,v]));
      const reviewed: Transcript = {
        ...transcript,
        reviewedBy: llm === "codex" ? "codex" : llm?.model ?? "similarity-rule",
        segments: transcript.segments.map(s => {
          const decision = byId.get(s.id);
          return { ...s, ...decision, dropped: s.dropped };
        }),
      };
      const current = get().plan;
      if (current === plan) set({ plan: withTranscript(current, reviewed) });
      else if(get().session!==session) finish(withTranscript(plan,reviewed));
      else if (!signal?.aborted && get().session === session && selectedClip()?.id===owner) set({ asrError: "剪辑计划已变化，请重新分析。" });
      if (!signal?.aborted && get().session === session && selectedClip()?.id===owner) set({ asrBusy: null });
    } catch (err) {
      if (!signal?.aborted && get().session === session && selectedClip()?.id===owner) set({ asrBusy: null, asrError: String(err instanceof Error ? err.message : err).replace(/^.*?asr:llm-review.*?Error: /, "") });
    } finally { unsubscribe(); }
  },

  toggleSegmentDropped(id) {
    const { plan } = get();
    if (!plan?.transcript) return;
    const seg = plan.transcript.segments.find((s) => s.id === id);
    if (!seg) return;
    const next=withTranscript(plan, {
      ...plan.transcript,
      segments: plan.transcript.segments.map(row => row.id === id
        ? { ...row, dropped: !row.dropped, restoredByUser: row.dropped } : row),
    });
    set({plan:next});recordLinkedChoice(plan,next);
  },

  setCandidatesDropped(ids, dropped) {
    const {plan, asrBusy} = get();
    if (!plan?.transcript?.reviewedBy || asrBusy) return;
    const selected = new Set(ids);
    const segments = plan.transcript.segments.map(row => selected.has(row.id) && row.dropped !== dropped
      ? {...row, dropped, restoredByUser: !dropped} : row);
    const next=withTranscript(plan,{...plan.transcript,segments});
    set({plan:next});recordLinkedChoice(plan,next);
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
 if(id && id===state.installedClipId && state.plan && !state.loading && (state.plan!==prev.plan || state.history!==prev.history || prev.loading)) updateClip(id,{plan:state.plan,history:state.history});
});
