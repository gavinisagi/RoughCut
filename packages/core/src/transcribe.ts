import {repairWhisperText} from "./whisper-text.js";
/**
 * whisper.cpp runner + transcript-to-segment alignment.
 * Contract (CLAUDE.md invariant 4): every whisper-cli invocation goes through
 * here. Lookup: ROUGHCUT_WHISPER env (binary or its directory) -> PATH.
 * The model file is user-provided: ROUGHCUT_WHISPER_MODEL env or option.
 */
import { isUtf8 } from "node:buffer";
import { execFile, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { buildFilterScript } from "./export.js";
import { writeFileSync } from "node:fs";
import { runFfmpeg, extractWav } from "./ffmpeg.js";
import type { ProgressCallback, SpeechSegment } from "./types.js";

const isWindows = process.platform === "win32";
const CANDIDATES = ["whisper-cli", "whisper-cpp", "main"];

let cachedWhisper: string | null = null;

function exeName(base: string): string {
  return isWindows ? `${base}.exe` : base;
}

/** RoughCut's recommended install location: ~/tools/whisper/{bin,models}. */
function recommendedDirs(): { bin: string[]; models: string } {
  const root = join(homedir(), "tools", "whisper");
  return { bin: [join(root, "bin", "Release"), join(root, "bin"), root], models: join(root, "models") };
}

function findBinaryIn(dir: string): string | null {
  for (const c of CANDIDATES) {
    const candidate = join(dir, exeName(c));
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Locate whisper-cli. Order: explicit override (GUI setting / CLI flag) ->
 * ROUGHCUT_WHISPER env (binary or directory) -> PATH -> the recommended
 * install location ~/tools/whisper (survives env vars set after app launch).
 */
export function whisperPath(override?: string): string {
  if (override && override.trim()) {
    const p = override.trim();
    if (existsSync(p) && statSync(p).isDirectory()) {
      const found = findBinaryIn(p);
      if (found) return found;
    } else if (existsSync(p)) {
      return p;
    }
    throw new Error(`whisper-cli 路径无效："${p}"`);
  }
  if (cachedWhisper) return cachedWhisper;
  const env = process.env.ROUGHCUT_WHISPER;
  if (env && env.trim()) {
    const p = env.trim();
    if (existsSync(p) && statSync(p).isDirectory()) {
      const found = findBinaryIn(p);
      if (found) return (cachedWhisper = found);
    } else if (existsSync(p)) {
      return (cachedWhisper = p);
    }
    throw new Error(`ROUGHCUT_WHISPER points at "${p}" but no whisper binary was found there.`);
  }
  for (const c of CANDIDATES) {
    const probe = spawnSync(exeName(c), ["--help"], { stdio: "ignore" });
    if (!probe.error) return (cachedWhisper = exeName(c));
  }
  for (const dir of recommendedDirs().bin) {
    const found = findBinaryIn(dir);
    if (found) return (cachedWhisper = found);
  }
  throw new Error(
    "whisper-cli not found. Install whisper.cpp (https://github.com/ggml-org/whisper.cpp), " +
      "put whisper-cli on PATH or set ROUGHCUT_WHISPER (recommended layout: ~/tools/whisper), " +
      "and download a model (e.g. ggml-large-v3-turbo.bin) referenced via ROUGHCUT_WHISPER_MODEL.",
  );
}

export function whisperAvailable(override?: string): boolean {
  try {
    whisperPath(override);
    return true;
  } catch {
    return false;
  }
}

/**
 * Default model file: ROUGHCUT_WHISPER_MODEL env, else the largest
 * ggml-*.bin found in the recommended models directory.
 */
export function defaultWhisperModel(): string | null {
  const m = process.env.ROUGHCUT_WHISPER_MODEL;
  if (m && existsSync(m)) return m;
  const dir = recommendedDirs().models;
  if (!existsSync(dir)) return null;
  const bins = readdirSync(dir)
    .filter((f) => /^ggml-.*\.bin$/.test(f))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).size - statSync(a).size);
  return bins[0] ?? null;
}

export interface WhisperSegment {
  words?: SpeechSegment["words"];
  start: number;
  end: number;
  text: string;
}

export interface TranscribeOptions {
  sourceKeep?: [number,number][];
  /** Explicit whisper-cli path (GUI setting); falls back to auto-discovery. */
  binary?: string;
  /** Path to a ggml/gguf model file. Falls back to ROUGHCUT_WHISPER_MODEL. */
  model?: string;
  /** ISO language code, e.g. "zh"; "auto" lets whisper detect. */
  language?: string;
  dualAlignment?: boolean;
  phraseTiming?: boolean;
  onProgress?: ProgressCallback;
}

// whisper.cpp can split one UTF-8 code point between neighbouring JSON token
// strings. Decode those bytes together only when the full row proves identity.
type Token={text:string;offsets?:{from:number;to:number}};
type WhisperJson={transcription?:{offsets?:{from:number;to:number};text?:string;tokens?:Token[]}[]};
export function parseWhisperSegments(bytes:Buffer):WhisperSegment[] {
  const data:WhisperJson=JSON.parse(bytes.toString("utf8"));
  repairWhisperText(bytes,data.transcription);
  const raw:WhisperJson|undefined=isUtf8(bytes)?undefined:JSON.parse(bytes.toString("latin1"));
  return (data.transcription??[]).flatMap((t,index)=>{
    if(typeof t.text!=="string")return [];
    let tokens=t.tokens;
    const original=raw?.transcription?.[index]?.tokens;
    if(original&&tokens?.some(token=>token.text.includes("\uFFFD"))){
      const merged:Token[]=[];
      let pending:Buffer|undefined,from=0,to=0;
      for(const token of original){
        if(token.text.startsWith("[_")){if(pending)break;continue;}
        const timing=token.offsets;
        if(!timing||timing.from<to||timing.to<=timing.from)break;
        if(!pending)from=timing.from;
        to=timing.to;
        const part=Buffer.from(token.text,"latin1");
        pending=pending?Buffer.concat([pending,part]):part;
        if(!isUtf8(pending))continue;
        merged.push({text:pending.toString(),offsets:{from,to}});
        pending=undefined;
      }
      tokens=!pending&&merged.map(w=>w.text).join("").trim()===t.text.trim()?merged:undefined;
    }
    return [{
      start:typeof t.offsets?.from==="number"?t.offsets.from/1000:NaN,
      end:typeof t.offsets?.to==="number"?t.offsets.to/1000:NaN,
      text:t.text,
      words:tokens?.filter(token=>token.offsets&&token.offsets.to>token.offsets.from&&
        !token.text.startsWith("[_")).map(token=>({
        text:token.text,start:token.offsets!.from/1000,end:token.offsets!.to/1000
      })),
    }];
  });
}

/** Run whisper.cpp on the file's audio and return timestamped segments. */
export async function transcribeAudio(
  inputPath: string,
  opts: TranscribeOptions = {},
): Promise<{ segments: WhisperSegment[]; engine: string; alignedRows?: SpeechSegment[] }> {
  const bin = whisperPath(opts.binary);
  const model = opts.model ?? defaultWhisperModel();
  if (!model) {
    throw new Error(
      "No whisper model. Pass --whisper-model / set ROUGHCUT_WHISPER_MODEL to a ggml model file " +
        "(download: https://huggingface.co/ggerganov/whisper.cpp).",
    );
  }
  if (!existsSync(model)) throw new Error(`Whisper model not found: ${model}`);

  const tmp = mkdtempSync(join(tmpdir(), "roughcut-asr-"));
  try {
    const wav = join(tmp, "audio.wav");
    if (opts.sourceKeep) {
      const graph = wav + ".txt";
      writeFileSync(graph, buildFilterScript(opts.sourceKeep,{video:false,audio:true}));
      await runFfmpeg(["-i",inputPath,"-filter_complex_script",graph,"-map","[aout]","-ac","1","-ar","16000",wav]);
    } else await extractWav(inputPath, wav, 16000); // whisper.cpp expects 16 kHz
    const outBase = join(tmp, "out");
    const args = [
      "-m", model,
      "-f", wav,
      "-l", opts.language ?? "auto",
      "-ojf",
      "-of", outBase,
      ...(opts.phraseTiming ? ["-ml", "48"] : []),
      "--print-progress",
    ];
    await new Promise<void>((resolve, reject) => {
      const child = spawn(bin, args, { windowsHide: true });
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        stderr += text;
        if (stderr.length > 65536) stderr = stderr.slice(-32768);
        const m = /progress\s*=\s*(\d+)%/.exec(text);
        if (m && opts.onProgress) opts.onProgress(Math.min(1, Number(m[1]) / 100));
      });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0
          ? resolve()
          : reject(new Error(`whisper exited with code ${code}:\n${stderr.slice(-1500)}`)),
      );
    });
    opts.onProgress?.(1);

    const jsonPath = `${outBase}.json`;
    if (!existsSync(jsonPath)) throw new Error("whisper produced no JSON output");
    const segments = parseWhisperSegments(readFileSync(jsonPath));
    const modelName = model.split(/[\\/]/).pop() ?? model;
    const engine = `whisper-cli/${modelName}`;
    if (!opts.dualAlignment) return { segments, engine };
    const root = process.env.ROUGHCUT_PARAFORMER_HOME || join(homedir(), "Library/Application Support/RoughCut/models/paraformer-zh-d7811ee");
    let alignedRows: SpeechSegment[];
    try {
      const result = join(tmp, "aligned.json");
      await promisify(execFile)(join(root, "env/bin/python"), [
        fileURLToPath(new URL("../tools/paraformer_review.py", import.meta.url)),
        join(root, "model"), wav, jsonPath, result,
      ], { timeout: 600_000, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, HF_HUB_OFFLINE: "1", MODELSCOPE_CACHE: join(root, "cache"), NUMBA_CACHE_DIR: join(root, "cache/numba"), PYTHONDONTWRITEBYTECODE: "1" } });
      alignedRows = JSON.parse(readFileSync(result, "utf8")) as SpeechSegment[];
      const timed = timedWhisperRows(segments, Infinity);
      for (const row of alignedRows) {
        const original = timed.find(r => r.text === row.text && r.start === row.start && r.end === row.end);
        if (original?.words) row.words = original.words;
      }
    } catch {
      alignedRows = timedWhisperRows(segments, Infinity).map(row => ({ ...row, alignment: "Paraformer 未完成，请试听" }));
    }
    return { segments, engine, alignedRows };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Assign whisper text to detected speech segments by maximum time overlap
 * (whisper's own segmentation follows voice activity, so crossings are rare).
 * Pure function.
 */
export function alignTranscript(
  whisper: WhisperSegment[],
  segments: SpeechSegment[],
): SpeechSegment[] {
  const texts = new Map<number, string[]>();
  for (const w of whisper) {
    if (!w.text.trim()) continue;
    let best: SpeechSegment | null = null;
    let bestOverlap = 0;
    for (const s of segments) {
      const overlap = Math.min(w.end, s.end) - Math.max(w.start, s.start);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = s;
      }
    }
    if (!best && segments.length > 0) {
      // No overlap at all (timestamp drift): snap to the nearest midpoint.
      const mid = (w.start + w.end) / 2;
      best = segments.reduce((a, b) =>
        Math.abs((a.start + a.end) / 2 - mid) <= Math.abs((b.start + b.end) / 2 - mid) ? a : b,
      );
    }
    if (best) {
      const list = texts.get(best.id);
      if (list) list.push(w.text);
      else texts.set(best.id, [w.text]);
    }
  }
  return segments.map((s) => {
    const joined = (texts.get(s.id) ?? []).join("").trim();
    return { ...s, text: joined.length > 0 ? joined : null };
  });
}

/** Keep original recognition IDs when ordering rows by source time. */
export function timedWhisperRows(asr: WhisperSegment[], duration: number): SpeechSegment[] {
  return asr.flatMap(({ start, end, text, words }, i): SpeechSegment[] => {
    if (!text.trim()) return [];
    const row = { id: i + 1, text: text.trim(), dropped: false };
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration) {
      return [{ ...row, start: 0, end: 0, timingUnavailable: true }];
    }
    const exact = words?.length && words.map(w => w.text).join("").trim() === row.text &&
      words.every((w,j) => w.start >= start && w.end <= end && w.end > w.start &&
        (!j || w.start >= words[j-1].end));
    return [{ ...row, start, end, ...(exact ? { words } : {}) }];
  }).sort((a, b) => Number(!!a.timingUnavailable) - Number(!!b.timingUnavailable) || a.start - b.start);
}
