/// <reference types="vite/client" />
import type { LlmConfig, SpeechSegment, VerdictItem } from "@roughcut/core/pure";
import type { ReviewTestResult } from "@roughcut/core";
import type { SessionPayload } from "../../main/session";

export interface ExportOpts {
  speeds?:import("@roughcut/core/pure").SpeedRange[];
    seamCurves?: [number,number][][];
    captionImages?: import("@roughcut/core").CaptionImage[];
  presenter?: import("@roughcut/core/pure").PresenterLayout;
  output?: string;
  audioOutput?: string;
  crf?: number;
  preset?: string;
  writeReport?: boolean;
}

export interface ExportOutcome {
  output: string | null;
  audioOutput: string | null;
  outputDurationSec: number | null;
  elapsedMs: number;
  reportPath: string | null;
}

declare global {
  interface Window {
    roughcut: {
      setInterfaceLanguage(language:"en"|"zh-CN"):void;
      confirmStage(plan:import("@roughcut/core").CutPlan, revision:number, clipId?:string, base?:import("@roughcut/core").CutPlan): Promise<ReturnType<typeof import("../../main/stages").editStages>>;
  stages(media: string, revision?: number, plan?: import("@roughcut/core").CutPlan, target?: number, name?: string, cutGroup?: "pause" | "segment", clipId?:string, inheritLegacy?:boolean): Promise<ReturnType<typeof import("../../main/stages").editStages>>;
      subtitleFont(id: string): Promise<ArrayBuffer>;
      getPathForFile(file: File): string;
      layoutFrames(path: string): Promise<number[]>;
      layoutAsset(): Promise<import("@roughcut/core/pure").MediaInfo | null>;
      releaseLayoutPreview(url: string): Promise<void>;
  layoutPreview(plan: unknown, layout: import("@roughcut/core/pure").PresenterLayout,curves?:[number,number][][]): Promise<string>;
      selectVideo(): Promise<string | null>;
      selectAssets(): Promise<string[] | null>;
      pauseAdvice(path:string,range?:[number,number]):Promise<import("@roughcut/core").PauseAdvice>;
      recomputeClip(plan:import("@roughcut/core").CutPlan, params:import("@roughcut/core").AnalysisParams): Promise<import("@roughcut/core").CutPlan>;
      prepareClip(path:string,size:number,params:import("@roughcut/core").AnalysisParams):Promise<import("@roughcut/core").CutPlan>;
      captionGroups(id:string,input:import("@roughcut/core").CaptionInput,config:LlmConfig|"codex"):Promise<import("@roughcut/core").CaptionDecision>;
      cancelCaptionGroups(id:string):void;
      semanticAnchors(rows:import("@roughcut/core").SemanticInput[],config:import("@roughcut/core").LlmConfig|"codex"):Promise<import("@roughcut/core").SemanticAnchor[]>;
      fillerAudio(path:string,parts:import("@roughcut/core/pure").SpeedRange[],recognize?:boolean):Promise<{audio:string;text:string;words:{text:string;start:number;end:number}[]}>;
      trackOverview(path:string,level:"wave"|"coarse"|"detail"):Promise<import("../../main/track-overview").TrackOverview>;
      retainSources(paths:string[]):Promise<void>;
      activateSource(path:string,needThumbs:boolean):Promise<{proxy?:string;thumbs?:import("../../main/session").ThumbsPayload}|null>;
      probeAsset(path:string):Promise<import("@roughcut/core").MediaInfo>;
      renderTrack(clips:import("../../main/project-render").RenderClip[],output?:string,options?:import("../../main/project-render").TrackRenderOptions):Promise<string>;
      writeSubtitles(path:string,text:string): Promise<void>;
  selectSavePath(defaultPath: string): Promise<string | null>;
      openVideo(path: string,warm?:boolean): Promise<SessionPayload>;
      exportCut(plan: unknown, opts: ExportOpts): Promise<ExportOutcome>;
      recentProjects():Promise<{path:string;time:number}[]>;
  forgetProject(path:string):Promise<{path:string;time:number}[]>;
  rememberProject(path:string,previous?:string):Promise<{path:string;time:number}[]>;
  openProjectFile(path?:string):Promise<{path:string;text:string}|null>;
  unsavedProject():Promise<number>;
  onTimelineHistory(cb:(redo:boolean)=>void):()=>void;
  savePlan(plan: unknown, defaultPath: string): Promise<string | null>;
      reveal(path: string): Promise<void>;
      asrAvailable(override?: string): Promise<boolean>;
      transcribe(opts: {
        timeline?: (import("@roughcut/core/pure").SpeedRange & {path:string;silent?:boolean})[];
        duration: number;
        sourceKeep?: [number,number][];
        whisperCli?: string;
        whisperModel?: string;
        language?: string;
      }): Promise<{ engine: string; segments: SpeechSegment[] }>;
      chapterFingerprint(input: import("@roughcut/core").ChapterInput): string;
      analyzeChapters(id: string, input: import("@roughcut/core").ChapterInput): Promise<import("@roughcut/core").Chapter[]>;
      cancelChapters(id: string): void;
      copyChapterText(text: string): Promise<void>;
      reviewCombined(id:string,plan:import("@roughcut/core").CutPlan,opts:{binary?:string;model?:string;language:string}):ReturnType<typeof import("@roughcut/core").proofreadAndReview>;
      cancelCombined(id:string):void;
      proofread(path:string, rows:import("@roughcut/core").SpeechSegment[]): Promise<{fixes:Record<number,import("@roughcut/core").CaptionFix[]>;boundaries:NonNullable<import("@roughcut/core").Transcript["boundaries"]>}>;
      codexAvailable(): Promise<boolean>;
      testLlm(config: LlmConfig | "codex"): Promise<ReviewTestResult>;
      llmReviewRun(segments: SpeechSegment[], config: LlmConfig | "codex", plan: import("@roughcut/core/pure").CutPlan, opts: {binary?: string; model?: string; language?: string}, requestId: string, batch?:boolean): Promise<VerdictItem[]>;
      onReviewProgress(cb: (id: string, stage: string, done: number, total: number) => void): () => void;
  onAsrProgress(cb: (ratio: number) => void): () => void;
      onExportProgress(cb: (ratio: number) => void): () => void;
      onProxyReady(cb: (url: string,path:string) => void): () => void;
      onProxyProgress(cb: (ratio: number,path:string) => void): () => void;
      onThumbsReady(
        cb: (thumbs: { intervalSec: number; images: ArrayBuffer[] },path:string) => void,
      ): () => void;
      onSmokeOpen(cb: (path: string, review: boolean) => void): () => void;
      onSmokePlay(cb: () => void): () => void;
      smokeDone(): Promise<void>;
    };
  }
}

export type { SessionPayload };
