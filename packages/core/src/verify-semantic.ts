import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {extractPcm} from "./ffmpeg.js";
import {transcribeAudio, type TranscribeOptions} from "./transcribe.js";
import {withSegmentDropped} from "./plan.js";
import type {CutPlan} from "./types.js";
import type {VerdictItem} from "./review.js";

const rate = 16000;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function wav(samples: Buffer) {
  const h = Buffer.alloc(44);
  h.write("RIFF"); h.writeUInt32LE(36 + samples.length, 4); h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(samples.length, 40);
  return Buffer.concat([h, samples]);
}

function roughJoin(left: Buffer, right: Buffer) {
  const count = Math.min(160, left.length / 2, right.length / 2);
  let before = 0, after = 0;
  for (let n = 0; n < count; n++) {
    before += left.readInt16LE(left.length - 2 * (n + 1)) ** 2;
    after += right.readInt16LE(2 * n) ** 2;
  }
  const jump = Math.abs(left.readInt16LE(left.length - 2) - right.readInt16LE(0));
  return jump > 1200 || Math.min(before,after) > count * 300 ** 2 ||
    (Math.max(before,after) > count * 1500 ** 2 && Math.abs(10*Math.log10((1+before)/(1+after))) > 18);
}

export async function verifySemantic(path: string, plan: CutPlan, verdicts: VerdictItem[], opts: TranscribeOptions, current: () => boolean, progress: (done: number, total: number) => void) {
  const candidates = verdicts.filter(v => v.verdict === "drop");
  progress(0, candidates.length);
  if (!candidates.length) return verdicts;
  const original = await extractPcm(path, rate);
  const pcm = plan.confirmedStage ? Buffer.concat(plan.confirmedStage.sourceKeep.map(([a,b]) =>
    original.subarray(Math.round(a*rate)*2,Math.round(b*rate)*2))) : original;
  const dir = await mkdtemp(join(tmpdir(), "roughcut-splice-"));
  const file = join(dir, "context.wav");
  const segments = plan.transcript!.segments;
  try {
    for (const [index, item] of candidates.entries()) {
      progress(index, candidates.length);
      if (!current()) throw new Error("素材已切换");
      if (item.verdict !== "drop") continue;
      const i = segments.findIndex(s => s.id === item.id);
      const seg = segments[i];
      if (!seg || seg.dropped) continue;
      item.verdict = "review";
      const fail = (why: string) => { item.reason += " · " + why; };
      const left = normalize(segments[i-1]?.text || "").slice(-3);
      const right = normalize(segments[i+1]?.text || "").slice(0,3);
      if (seg.timingUnavailable || left.length < 2 || right.length < 2 || (seg.alignment && seg.alignment !== "两路一致")) {
        fail("边界需试听"); continue;
      }
      if (plan.transcript!.segments[i-1]?.dropped || plan.transcript!.segments[i+1]?.dropped) {
        fail("相邻剪口需试听"); continue;
      }
      const trial = withSegmentDropped(plan, seg.id, true);
      const pieces = trial.keepSegments.map(([a,b]) => [Math.max(a,seg.start-3), Math.min(b,seg.end+3)])
        .filter(([a,b]) => b>a).map(([a,b]) => pcm.subarray(Math.round(a*rate)*2,Math.round(b*rate)*2)).filter(p => p.length>=2);
      if (pieces.length < 2 || pieces.some((p,j) => j>0 && roughJoin(pieces[j-1],p))) {
        fail("接缝待确认"); continue;
      }
      try {
        // Confirm the source anchors independently before trusting a splice decode.
        const readSpeech = async (buf: Buffer) => {
          await writeFile(file,wav(buf));
          const result = await transcribeAudio(file,opts);
          return normalize(result.segments.map(s => s.text).join(""));
        };
        const before = await readSpeech(pcm.subarray(Math.max(0,Math.round((seg.start-3)*rate))*2,
          Math.round((seg.end+3)*rate)*2));
        if (!before.includes(left) || !before.includes(right) || !before.includes(normalize(seg.text || ""))) {
          fail("原音复查未确认文字边界"); continue;
        }
        await writeFile(file,wav(Buffer.concat(pieces)));
        const decoded = await transcribeAudio(file,opts);
        if (!normalize(decoded.segments.map(s => s.text).join("")).includes(left+right)) {
          fail("复转录未确认左右邻词"); continue;
        }
        item.verdict = "drop";
        if (!seg.restoredByUser) plan = trial;
        item.reason += " · 接缝及邻词已核验";
      } catch { fail("局部复转录未完成"); }
    }
    progress(candidates.length, candidates.length);
    return verdicts;
  } finally { await rm(dir,{recursive:true,force:true}); }
}
