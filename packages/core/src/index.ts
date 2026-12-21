export * from "./types.js";
export * from "./ffmpeg.js";
export * from "./analysis.js";
export * from "./detect.js";
export * from "./plan.js";
export * from "./export.js";
export * from "./transcribe.js";
export * from "./review.js";
export * from "./codex-review.js";

import { analyzeAudio } from "./analysis.js";
import { probeMedia } from "./ffmpeg.js";
import { buildPlan } from "./plan.js";
import type { AnalysisParams, AudioAnalysis, CutPlan, MediaInfo } from "./types.js";
import { DEFAULT_PARAMS } from "./types.js";

export interface AnalyzeFileResult {
  media: MediaInfo;
  analysis: AudioAnalysis;
  plan: CutPlan;
}

/** High-level: probe + decode + detect + plan in one call. */
export async function analyzeFile(
  path: string,
  params: Partial<AnalysisParams> = {},
): Promise<AnalyzeFileResult> {
  const merged: AnalysisParams = { ...DEFAULT_PARAMS, ...params };
  const media = await probeMedia(path);
  const analysis = await analyzeAudio(path);
  const plan = buildPlan(media, analysis, merged);
  return { media, analysis, plan };
}

export * from "./test-review-settings.js";
export * from "./presenter.js";
export * from "./caption-text.js";

export * from "./proofread.js";
export * from "./spoken-review.js";

export * from "./speed.js";

export * from "./semantic-anchors.js";

export {presenterGraph} from "./presenter-graph.js";
export {preparePresenterGraph} from "./presenter-export.js";

export * from "./chapters.js";
export * from "./adaptive.js";
export * from "./caption-groups.js";
export * from "./adopt-review.js";
export * from "./project-captions.js";
export * from "./caption-model.js";
export {subtitleDocument} from "./caption-srt.js";
export * from "./local-vad.js";
