import {createHash} from "node:crypto";
import type { Chapter, ChapterInput, LlmConfig, ReviewTestResult } from "@roughcut/core";
import { contextBridge, ipcRenderer, webUtils } from "electron";

export interface RoughcutApi {
      chapterFingerprint(input: ChapterInput): string;
      analyzeChapters(id: string, input: ChapterInput): Promise<Chapter[]>;
      cancelChapters(id: string): void;
      copyChapterText(text: string): Promise<void>;
  setInterfaceLanguage(language:"en"|"zh-CN"):void;
  /** Resolve the on-disk path of a dropped File (File.path was removed in Electron 32). */
  confirmStage(plan:import("@roughcut/core").CutPlan, revision:number, clipId?:string, base?:import("@roughcut/core").CutPlan): Promise<ReturnType<typeof import("../main/stages").editStages>>;
  stages(media: string, revision?: number, plan?: import("@roughcut/core").CutPlan, target?: number, name?: string, cutGroup?: "pause" | "segment", clipId?:string, inheritLegacy?:boolean): Promise<ReturnType<typeof import("../main/stages").editStages>>;
  subtitleFont(id: string): Promise<ArrayBuffer>;
  getPathForFile(file: File): string;
  layoutFrames(path: string): Promise<number[]>;
  layoutAsset(): Promise<unknown>;
  releaseLayoutPreview(url: string): Promise<void>;
  layoutPreview(plan: unknown, layout: unknown,curves?:[number,number][][]): Promise<string>;
  selectVideo(): Promise<string | null>;
      selectAssets(): Promise<string[] | null>;
      pauseAdvice(path:string,range?:[number,number]):Promise<import("@roughcut/core").PauseAdvice>;
      recomputeClip(plan:import("@roughcut/core").CutPlan, params:import("@roughcut/core").AnalysisParams): Promise<import("@roughcut/core").CutPlan>;
      prepareClip(path:string,size:number,params:import("@roughcut/core").AnalysisParams):Promise<import("@roughcut/core").CutPlan>;
      captionGroups(id:string,input:import("@roughcut/core").CaptionInput,config:LlmConfig|"codex"):Promise<import("@roughcut/core").CaptionDecision>;
      cancelCaptionGroups(id:string):void;
      semanticAnchors(rows:import("@roughcut/core").SemanticInput[],config:import("@roughcut/core").LlmConfig|"codex"):Promise<import("@roughcut/core").SemanticAnchor[]>;
      fillerAudio(path:string,parts:import("@roughcut/core/pure").SpeedRange[],recognize?:boolean):Promise<{audio:string;text:string;words:{text:string;start:number;end:number}[]}>;
      trackOverview(path:string,level:"wave"|"coarse"|"detail"):Promise<import("../main/track-overview").TrackOverview>;
      retainSources(paths:string[]):Promise<void>;
      activateSource(path:string,needThumbs:boolean):Promise<{proxy?:string;thumbs?:import("../main/session").ThumbsPayload}|null>;
      probeAsset(path:string):Promise<import("@roughcut/core").MediaInfo>;
      renderTrack(clips:import("../main/project-render").RenderClip[],output?:string,options?:import("../main/project-render").TrackRenderOptions):Promise<string>;
  writeSubtitles(path:string,text:string): Promise<void>;
  selectSavePath(defaultPath: string): Promise<string | null>;
  openVideo(path: string,warm?:boolean): Promise<unknown>;
  exportCut(plan: unknown, opts: unknown): Promise<unknown>;
  recentProjects():Promise<{path:string;time:number}[]>;
  forgetProject(path:string):Promise<{path:string;time:number}[]>;
  rememberProject(path:string,previous?:string):Promise<{path:string;time:number}[]>;
  openProjectFile(path?:string):Promise<{path:string;text:string}|null>;
  unsavedProject():Promise<number>;
  onTimelineHistory(cb:(redo:boolean)=>void):()=>void;
  savePlan(plan: unknown, defaultPath: string): Promise<string | null>;
  reveal(path: string): Promise<void>;
  asrAvailable(override?: string): Promise<boolean>;
  transcribe(opts: unknown): Promise<unknown>;
  reviewCombined(id:string,plan:import("@roughcut/core").CutPlan,opts:{binary?:string;model?:string;language:string}):ReturnType<typeof import("@roughcut/core").proofreadAndReview>;
  cancelCombined(id:string):void;
  proofread(path:string, rows:import("@roughcut/core").SpeechSegment[]): Promise<{fixes:Record<number,import("@roughcut/core").CaptionFix[]>;boundaries:NonNullable<import("@roughcut/core").Transcript["boundaries"]>}>;
  codexAvailable(): Promise<boolean>;
      testLlm(config: LlmConfig | "codex"): Promise<ReviewTestResult>;
  llmReviewRun(segments: unknown, config: unknown, plan: unknown, opts: unknown, requestId: string, batch?:boolean): Promise<unknown>;
  onReviewProgress(cb: (id: string, stage: string, done: number, total: number) => void): () => void;
  onAsrProgress(cb: (ratio: number) => void): () => void;
  onExportProgress(cb: (ratio: number) => void): () => void;
  onProxyReady(cb: (url: string,path:string) => void): () => void;
  onProxyProgress(cb: (ratio: number,path:string) => void): () => void;
  onThumbsReady(cb: (thumbs: { intervalSec: number; images: ArrayBuffer[] },path:string) => void): () => void;
  onSmokeOpen(cb: (path: string, review: boolean) => void): () => void;
  onSmokePlay(cb: () => void): () => void;
  smokeDone(): Promise<void>;
}

const api: RoughcutApi = {
  setInterfaceLanguage: language=>ipcRenderer.send("interface:language",language),
  confirmStage:(...args)=>ipcRenderer.invoke("plan:confirm",...args),
  stages: (...args) => ipcRenderer.invoke("plan:stages", ...args),
  subtitleFont: (id) => ipcRenderer.invoke("subtitle:font", id),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  layoutFrames: path => ipcRenderer.invoke("layout:frames", path),
  layoutAsset: () => ipcRenderer.invoke("layout:asset"),
  releaseLayoutPreview: url => ipcRenderer.invoke("layout:release",url),
  layoutPreview: (plan, layout,curves) => ipcRenderer.invoke("layout:preview", plan, layout,curves),
  selectAssets: () => ipcRenderer.invoke("dialog:selectVideo",true),
  pauseAdvice:(...args)=>ipcRenderer.invoke("project:advice",...args),
  recomputeClip:(...args)=>ipcRenderer.invoke("project:recompute",...args),
  prepareClip: (path,size,params) => ipcRenderer.invoke("project:prepareClip",path,size,params),
  captionGroups:(id,input,config)=>ipcRenderer.invoke("captions:group",id,input,config),
  cancelCaptionGroups:id=>ipcRenderer.send("captions:cancel",id),
  semanticAnchors:(rows,config)=>ipcRenderer.invoke("speech:anchors",rows,config),
  fillerAudio:(path,parts,recognize)=>ipcRenderer.invoke("filler:audio",path,parts,recognize),
  trackOverview:(path,level)=>ipcRenderer.invoke("project:overview",path,level),
  retainSources:paths=>ipcRenderer.invoke("project:retain",paths),
  activateSource:(path,needThumbs)=>ipcRenderer.invoke("session:activate",path,needThumbs),
  probeAsset: path => ipcRenderer.invoke("project:probe",path),
  renderTrack: (clips,output,options) => ipcRenderer.invoke("project:render",clips,output,options),
  selectVideo: () => ipcRenderer.invoke("dialog:selectVideo"),
  writeSubtitles: (path,text) => ipcRenderer.invoke("subtitles:write",path,text),
  selectSavePath: (defaultPath) => ipcRenderer.invoke("dialog:selectSave", defaultPath),
  openVideo: (path,warm) => ipcRenderer.invoke("session:open", path,warm),
  exportCut: (plan, opts) => ipcRenderer.invoke("session:export", plan, opts),
  recentProjects:()=>ipcRenderer.invoke("project:list"),
  forgetProject:path=>ipcRenderer.invoke("project:forget",path),
  rememberProject:(path,previous)=>ipcRenderer.invoke("project:remember",path,previous),
  openProjectFile:path=>ipcRenderer.invoke("project:open",path),
  unsavedProject:()=>ipcRenderer.invoke("project:unsaved"),
  onTimelineHistory:cb=>{
    const handler=(_:Electron.IpcRendererEvent,redo:boolean)=>cb(redo);
    ipcRenderer.on("timeline:history",handler);
    return ()=>{ipcRenderer.off("timeline:history",handler);};
  },
  savePlan: (plan, defaultPath) => ipcRenderer.invoke("plan:save", plan, defaultPath),
  reveal: (path) => ipcRenderer.invoke("shell:reveal", path),
  asrAvailable: (override) => ipcRenderer.invoke("asr:available", override),
  transcribe: (opts) => ipcRenderer.invoke("asr:transcribe", opts),
  chapterFingerprint: input => createHash("sha256").update(JSON.stringify(input)).digest("hex"),
  analyzeChapters: (id, input) => ipcRenderer.invoke("chapters:analyze", id, input),
  cancelChapters: id => ipcRenderer.send("chapters:cancel", id),
  copyChapterText: text => ipcRenderer.invoke("chapters:copy", text),
  reviewCombined:(...args)=>ipcRenderer.invoke("asr:combined",...args),
  cancelCombined:id=>ipcRenderer.send("asr:cancel-combined",id),
  proofread:(path,rows)=>ipcRenderer.invoke("asr:proofread",path,rows),
  codexAvailable: () => ipcRenderer.invoke("asr:codex-available"),
  testLlm: (config) => ipcRenderer.invoke("asr:test-llm", config),
  llmReviewRun: (...args) => ipcRenderer.invoke("asr:llm-review", ...args),
  onReviewProgress: cb => {
    const listener = (_event: unknown, id: string, stage: string, done: number, total: number) => cb(id,stage,done,total);
    ipcRenderer.on("asr:review-progress", listener);
    return () => ipcRenderer.removeListener("asr:review-progress", listener);
  },
  onAsrProgress: (cb) => {
    const listener = (_e: unknown, ratio: number) => cb(ratio);
    ipcRenderer.on("asr:progress", listener);
    return () => ipcRenderer.removeListener("asr:progress", listener);
  },
  onExportProgress: (cb) => {
    const listener = (_e: unknown, ratio: number) => cb(ratio);
    ipcRenderer.on("export:progress", listener);
    return () => ipcRenderer.removeListener("export:progress", listener);
  },
  onProxyReady: (cb) => {
    const listener = (_e: unknown, url: string,path:string) => cb(url,path);
    ipcRenderer.on("session:proxy-ready", listener);
    return () => ipcRenderer.removeListener("session:proxy-ready", listener);
  },
  onProxyProgress: (cb) => {
    const listener = (_e: unknown, ratio: number,path:string) => cb(ratio,path);
    ipcRenderer.on("session:proxy-progress", listener);
    return () => ipcRenderer.removeListener("session:proxy-progress", listener);
  },
  onThumbsReady: (cb) => {
    const listener = (_e: unknown, thumbs: { intervalSec: number; images: ArrayBuffer[] },path:string) =>
      cb(thumbs,path);
    ipcRenderer.on("session:thumbs-ready", listener);
    return () => ipcRenderer.removeListener("session:thumbs-ready", listener);
  },
  onSmokeOpen: (cb) => {
    const listener = (_e: unknown, path: string, review: boolean) => cb(path, review);
    ipcRenderer.on("smoke:open", listener);
    return () => ipcRenderer.removeListener("smoke:open", listener);
  },
  onSmokePlay: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("smoke:play", listener);
    return () => ipcRenderer.removeListener("smoke:play", listener);
  },
  smokeDone: () => ipcRenderer.invoke("smoke:done"),
};

contextBridge.exposeInMainWorld("roughcut", api);
