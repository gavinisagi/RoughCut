import {create} from "zustand";
import {chapterInput} from "./chapter-snapshot";
import {project} from "./project";
import {flushCutParams} from "./store";

type Outcome = "idle" | "running" | "cancelled" | "failed" | "stale";
export const chapterJob = create<{phase: Outcome; error: string}>(() => ({phase: "idle", error: ""}));
let controller: AbortController | undefined;

export function cancelChapters() {
  controller?.abort();
}

export function resetChapterJob() {
  cancelChapters();
  controller = undefined;
  chapterJob.setState({phase: "idle", error: ""});
}

export async function runChapters(signal?: AbortSignal,reuse=false) {
  if (controller || signal?.aborted) return;
  flushCutParams();
  const input = chapterInput(project.getState());
  if (!input.rows.length) {
    chapterJob.setState({phase: "idle", error: ""});
    return;
  }

  const fingerprint = window.roughcut.chapterFingerprint(input);
  if(reuse&&project.getState().chapterRecord?.fingerprint===fingerprint){
    chapterJob.setState({phase:"idle",error:""});
    return;
  }
  const request = new AbortController();
  const id = crypto.randomUUID();
  controller = request;
  chapterJob.setState({phase: "running", error: ""});
  const stop = () => request.abort();
  const cancel = () => window.roughcut.cancelChapters(id);
  signal?.addEventListener("abort", stop, {once: true});
  request.signal.addEventListener("abort", cancel, {once: true});
  let stale = false;
  const unsubscribe = project.subscribe((current, previous) => {
    if (current.clips === previous.clips && current.captionChanges === previous.captionChanges) return;
    if (window.roughcut.chapterFingerprint(chapterInput(current)) === fingerprint) return;
    stale = true;
    stop();
  });
  try {
    const chapters = await window.roughcut.analyzeChapters(id, input);
    if (controller === request && !request.signal.aborted) {
      project.setState({chapterRecord: {fingerprint, chapters}});
      chapterJob.setState({phase: "idle", error: ""});
    }
  } catch (error) {
    if (controller === request && !request.signal.aborted) {
      chapterJob.setState({phase: "failed", error: error instanceof Error ? error.message : String(error)});
    }
  } finally {
    unsubscribe();
    signal?.removeEventListener("abort", stop);
    request.signal.removeEventListener("abort", cancel);
    if (controller === request) {
      controller = undefined;
      if (request.signal.aborted) chapterJob.setState({phase: stale ? "stale" : "cancelled", error: ""});
    }
  }
}
