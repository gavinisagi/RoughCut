/**
 * End-to-end: synthesize a video with known speech/pause layout, then verify
 * the CLI detects the pauses and exports a file of the expected length.
 * Requires ffmpeg/ffprobe on PATH (same requirement as the product itself).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CLI = resolve(__dirname, "..", "bin", "roughcut.js");
const SR = 44100;
/** Speech intervals in seconds; pauses are [2,3.5] (1.5s) and [5.5,6.3] (0.8s). */
const SPEECH: [number, number][] = [
  [0, 2],
  [3.5, 5.5],
  [6.3, 8.3],
];
const DURATION = 8.3;

let dir: string;
let inputPath: string;

function writeWavWithSpeech(path: string): void {
  const total = Math.round(DURATION * SR);
  const samples = new Int16Array(total);
  for (const [s, e] of SPEECH) {
    const from = Math.round(s * SR);
    const to = Math.min(total, Math.round(e * SR));
    for (let i = from; i < to; i++) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / SR) * 0.4 * 32767);
    }
  }
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  Buffer.from(samples.buffer).copy(buf, 44);
  writeFileSync(path, buf);
}

function runCli(args: string[]): { stdout: string; stderr: string; status: number } {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { stdout: res.stdout ?? "", stderr: res.stderr ?? "", status: res.status ?? -1 };
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "roughcut-e2e-"));
  const wav = join(dir, "speech.wav");
  writeWavWithSpeech(wav);
  inputPath = join(dir, "input.mp4");
  execFileSync(
    "ffmpeg",
    [
      "-v", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30",
      "-i", wav,
      "-t", String(DURATION),
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      inputPath,
    ],
    { stdio: "pipe" },
  );
}, 60_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("roughcut CLI e2e", () => {
  it("probe reports the synthesized media", () => {
    const { stdout, status } = runCli(["probe", inputPath, "--json"]);
    expect(status).toBe(0);
    const media = JSON.parse(stdout);
    expect(media.durationSec).toBeGreaterThan(8.2);
    expect(media.durationSec).toBeLessThan(8.5);
    expect(media.video.codec).toBe("h264");
    expect(media.audio.codec).toBe("aac");
  });

  it("analyze finds both pauses at the right places", () => {
    const { stdout, status } = runCli(["analyze", inputPath, "--json"]);
    expect(status).toBe(0);
    const plan = JSON.parse(stdout);
    expect(plan.schemaVersion).toBe(8);
    expect(plan.cuts).toHaveLength(2);
    expect(plan.cuts.every((c: { kind: string }) => c.kind === "pause")).toBe(true);

    const [c1, c2] = plan.cuts;
    expect(c1.pause[0]).toBeCloseTo(2.0, 1);
    expect(c1.pause[1]).toBeCloseTo(3.5, 1);
    expect(c1.removedDuration).toBeCloseTo(1.2, 1);
    expect(c2.pause[0]).toBeCloseTo(5.5, 1);
    expect(c2.pause[1]).toBeCloseTo(6.3, 1);
    expect(c2.removedDuration).toBeCloseTo(0.5, 1);

    // After cutting, both pauses shrink to targetGap (0.3s default).
    expect(plan.stats.removedDuration).toBeCloseTo(1.7, 1);
    expect(plan.keepSegments.length).toBe(3);
  });

  it("respects a custom target gap", () => {
    const { stdout, status } = runCli([
      "analyze", inputPath, "--json", "--target-gap", "0.5",
    ]);
    expect(status).toBe(0);
    const plan = JSON.parse(stdout);
    // Removed = (1.5 - 0.5) + (0.8 - 0.5) = 1.3
    expect(plan.stats.removedDuration).toBeCloseTo(1.3, 1);
  });

  it("accepts negative threshold via space and equals syntax", () => {
    for (const args of [
      ["analyze", inputPath, "--json", "--threshold", "-50"],
      ["analyze", inputPath, "--json", "--threshold=-50"],
    ]) {
      const { stdout, status } = runCli(args);
      expect(status).toBe(0);
      expect(JSON.parse(stdout).params.thresholdDb).toBe(-50);
    }
  });

  it("cut exports a tightened video plus report", () => {
    const out = join(dir, "out.mp4");
    const report = join(dir, "report.json");
    const { status, stderr } = runCli([
      "cut", inputPath, "-o", out, "--report", report, "--preset", "ultrafast",
    ]);
    expect(status, stderr).toBe(0);
    expect(existsSync(out)).toBe(true);

    const probed = JSON.parse(runCli(["probe", out, "--json"]).stdout);
    // Expected 8.3 - 1.7 = 6.6s, allow encoder/frame tolerance.
    expect(probed.durationSec).toBeGreaterThan(6.4);
    expect(probed.durationSec).toBeLessThan(6.85);

    const rep = JSON.parse(readFileSync(report, "utf8"));
    expect(rep.schemaVersion).toBe(8);
    expect(rep.cuts).toHaveLength(2);
    expect(rep.export.output).toBe(out);
  });

  it("cut --plan honors a hand-disabled cut (stale keepSegments recomputed)", () => {
    const planPath = join(dir, "plan.json");
    const a = runCli(["analyze", inputPath, "--json", "-o", planPath]);
    expect(a.status).toBe(0);
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    // Contract: cuts are the source of truth. Flipping `enabled` is all a
    // hand edit needs; the CLI recomputes keepSegments/stats on load.
    plan.cuts[0].enabled = false;
    writeFileSync(planPath, JSON.stringify(plan), "utf8");

    const out = join(dir, "out-plan.mp4");
    const r = runCli(["cut", inputPath, "-o", out, "--plan", planPath, "--preset", "ultrafast"]);
    expect(r.status, r.stderr).toBe(0);
    const probed = JSON.parse(runCli(["probe", out, "--json"]).stdout);
    // Only the 0.5s cut applies: 8.3 - 0.5 = 7.8
    expect(probed.durationSec).toBeGreaterThan(7.6);
    expect(probed.durationSec).toBeLessThan(8.05);
  });

  it("cut --plan executes transcript segment drops (v2)", () => {
    const planPath = join(dir, "plan-v2.json");
    const a = runCli(["analyze", inputPath, "--json"]);
    expect(a.status).toBe(0);
    const plan = JSON.parse(a.stdout);
    // Known synthesized layout: speech 0-2 / 3.5-5.5 / 6.3-8.3.
    plan.transcript = {
      engine: "mock",
      reviewedBy: null,
      segments: [
        { id: 1, start: 0, end: 2, text: "第一段", dropped: false },
        { id: 2, start: 3.5, end: 5.5, text: "第二段（重说草稿）", dropped: true },
        { id: 3, start: 6.3, end: 8.3, text: "第三段", dropped: false },
      ],
    };
    writeFileSync(planPath, JSON.stringify(plan), "utf8");

    const out = join(dir, "out-v2.mp4");
    const r = runCli(["cut", inputPath, "-o", out, "--plan", planPath, "--preset", "ultrafast"]);
    expect(r.status, r.stderr).toBe(0);
    const probed = JSON.parse(runCli(["probe", out, "--json"]).stdout);
    // Dropped middle segment merges both pauses: 8.3 - 4.0 = 4.3.
    expect(probed.durationSec).toBeGreaterThan(4.1);
    expect(probed.durationSec).toBeLessThan(4.55);
  });

  it("cut --plan --apply-review drops verdict:drop segments", () => {
    const planPath = join(dir, "plan-review.json");
    const a = runCli(["analyze", inputPath, "--json"]);
    expect(a.status).toBe(0);
    const plan = JSON.parse(a.stdout);
    plan.transcript = {
      engine: "mock",
      reviewedBy: "mock-llm",
      segments: [
        { id: 1, start: 0, end: 2, text: "第一段", dropped: false },
        { id: 2, start: 3.5, end: 5.5, text: "第二段", dropped: false },
        { id: 3, start: 6.3, end: 8.3, text: "第三段（表达差）", verdict: "drop", reason: "表达不佳", dropped: false },
      ],
    };
    writeFileSync(planPath, JSON.stringify(plan), "utf8");

    const out = join(dir, "out-review.mp4");
    const r = runCli([
      "cut", inputPath, "-o", out, "--plan", planPath, "--apply-review", "--preset", "ultrafast",
    ]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toContain("1 segment(s) marked dropped");
    const probed = JSON.parse(runCli(["probe", out, "--json"]).stdout);
    // Pause cut 1.2s + tail segment removal 2.605s -> ~4.495s output.
    expect(probed.durationSec).toBeGreaterThan(4.3);
    expect(probed.durationSec).toBeLessThan(4.75);
  });

  it("audio-only input exports an audio file, not a video container", () => {
    const src = join(dir, "speech.wav");
    const out = join(dir, "from-audio.wav");
    const r = runCli(["cut", src, "-o", out, "--json"]);
    expect(r.status, r.stderr).toBe(0);
    const probed = JSON.parse(runCli(["probe", out, "--json"]).stdout);
    expect(probed.video).toBeNull();
    expect(probed.audio.codec).toBe("pcm_s16le");
    expect(probed.durationSec).toBeGreaterThan(6.4);
    expect(probed.durationSec).toBeLessThan(6.85);
  });

  it("audio-only export works", () => {
    const outWav = join(dir, "out.wav");
    const r = runCli(["cut", inputPath, "--audio", outWav]);
    expect(r.status, r.stderr).toBe(0);
    const probed = JSON.parse(runCli(["probe", outWav, "--json"]).stdout);
    expect(probed.durationSec).toBeGreaterThan(6.4);
    expect(probed.durationSec).toBeLessThan(6.85);
  });
});

it.skipIf(process.platform === "win32")("reviews transcriptions and saved plans without changing user cuts", () => {
  const whisper = join(dir, "fake-whisper");
  const codex = join(dir, "fake-codex");
  const planPath = join(dir, "codex-plan.json");
  const reviewedPath = join(dir, "codex-reviewed.json");
  writeFileSync(whisper, `#!/usr/bin/env node
require("node:fs").writeFileSync(process.argv[process.argv.indexOf("-of")+1]+".json",
  JSON.stringify({transcription:[{offsets:{from:0,to:1000},text:"synthetic take"}]}));`, { mode: 0o700 });
  writeFileSync(codex, `#!/usr/bin/env node
process.stdin.resume();
process.stdin.on("end", () => require("node:fs").writeFileSync(process.argv[process.argv.indexOf("--output-last-message")+1],
  '[{"id":1,"verdict":"drop","reason":"retake"}]'));`, { mode: 0o700 });
  const env = { ...process.env, ROUGHCUT_WHISPER: whisper, ROUGHCUT_CODEX: codex };
  const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env });
  const transcribed = run(["transcribe", inputPath, "--whisper-model", whisper, "--review", "--review-provider", "codex", "-o", planPath, "--json"]);
  expect(transcribed.status, transcribed.stderr).toBe(0);
  const plan = JSON.parse(transcribed.stdout);
  expect(plan.transcript.reviewedBy).toBe("codex");
  expect(plan.transcript.segments[0]).toMatchObject({verdict:"drop", dropped:false});
  plan.cuts[0].enabled = false;
  const source = JSON.stringify(plan);
  writeFileSync(planPath, source);
  const args = ["review", "--plan", planPath, "--review-provider", "codex", "-o", reviewedPath, "--json"];
  const reviewed = run(args);
  expect(reviewed.status, reviewed.stderr).toBe(0);
  expect(JSON.parse(reviewed.stdout).cuts).toEqual(plan.cuts);
  const previous = readFileSync(reviewedPath, "utf8");
  writeFileSync(codex, "#!/usr/bin/env node\nprocess.exit(1);");
  expect(run(args).status).not.toBe(0);
  expect(readFileSync(planPath, "utf8")).toBe(source);
  expect(readFileSync(reviewedPath, "utf8")).toBe(previous);
});

it("discovers a cut and returns paths to finished artifacts", () => {
  const catalog = JSON.parse(runCli(["capabilities"]).stdout);
  const command = catalog.commands.find((item: {name:string}) => item.name === "cut");
  const output = join(dir, "agent final.mp4");
  const args = command.example.map((arg: string) => arg === "input.mp4" ? inputPath : arg === "final.mp4" ? output : arg);
  const run = runCli(args);
  expect(run.status).toBe(0);
  const result = JSON.parse(run.stdout);
  expect(result).toMatchObject({protocolVersion:1,ok:true,artifacts:{output,audio:null,report:output+".report.json"}});
  expect(existsSync(output)).toBe(true);
  expect(JSON.parse(readFileSync(result.artifacts.report,"utf8")).export.output).toBe(output);
  expect(result.durationSec).toBeGreaterThan(0);
  expect(result.durationSec).toBeLessThan(DURATION);
});

it("reports a standalone audio export and structured failures", () => {
  const audio = join(dir,"agent.wav");
  const run = runCli(["cut", inputPath, "--audio", audio, "--result"]);
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout).artifacts).toMatchObject({output:null,audio});
  expect(existsSync(audio)).toBe(true);
  for (const args of [["cut", inputPath, "--result"], ["cut",join(dir,"absent.mp4"),"-o",audio,"--result"]]) {
    const failed = runCli(args);
    expect(failed.status).not.toBe(0);
    expect(JSON.parse(failed.stdout)).toMatchObject({ok:false,error:{code:"COMMAND_FAILED",message:expect.any(String)}});
  }
});

it.skipIf(process.platform==="win32")("auto-edits one input with the spoken workflow and keeps review suggestions pending",()=>{
  const whisper=join(dir,"auto-whisper"), codex=join(dir,"auto-codex");
  writeFileSync(whisper,`#!/usr/bin/env node
require("fs").writeFileSync(process.argv[process.argv.indexOf("-of")+1]+".json",
 JSON.stringify({transcription:[{offsets:{from:0,to:1000},text:"example speech"}]}));`,{mode:0o700});
  writeFileSync(codex,`#!/usr/bin/env node
const fs=require("fs"),args=process.argv;
process.stdin.resume();
process.stdin.on("end",()=>{
 const i=args.indexOf("--output-schema");
 const schema=i<0?null:JSON.parse(fs.readFileSync(args[i+1]));
 const result=!schema?[1,2].map(id=>({id,verdict:"keep",reason:""}))
   :schema.properties.boundaries?{last:1,edits:[],boundaries:[]}
   :{last:1,edits:[{id:1,verdict:"review",anchor:"example speech",reason:"check"}]};
 fs.writeFileSync(args[args.indexOf("--output-last-message")+1],JSON.stringify(result));
});`,{mode:0o700});
  const env={...process.env,ROUGHCUT_CODEX:codex,ROUGHCUT_WHISPER:whisper,ROUGHCUT_WHISPER_MODEL:whisper,
    ROUGHCUT_PARAFORMER_HOME:join(dir,"absent"),ROUGHCUT_LLM_KEY:""};
  const run=spawnSync(process.execPath,[CLI,"auto-edit",inputPath],{encoding:"utf8",env});
  expect(run.status,run.stdout+run.stderr).toBe(0);
  const result=JSON.parse(run.stdout);
  expect(result.reviewedBy).toBe("codex");
  expect(existsSync(result.artifacts.output??result.artifacts.audio)).toBe(true);
  const report=JSON.parse(readFileSync(result.artifacts.report,"utf8"));
  expect(report.confirmedStage.sourceKeep.length).toBeGreaterThan(1);
  expect(report.transcript.proofread).toBe(true);
  expect(report.transcript.segments[0]).toMatchObject({verdict:"review",dropped:false});
  const invalid=runCli(["auto-edit"]);
  expect(invalid.status).not.toBe(0);
  expect(JSON.parse(invalid.stdout).ok).toBe(false);
});
