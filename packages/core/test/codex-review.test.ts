import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { codexReview, parseCodexReview } from "../src/codex-review.js";

const dir = mkdtempSync(join(tmpdir(), "roughcut-fake-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const segments = [{ id: 7, start: 0, end: 1, text: "synthetic speech", dropped: false }];
const item = { id: 7, verdict: "keep", reason: "" };

function fake(name: string, script: string) {
  const path = join(dir, name);
  writeFileSync(path, "#!/usr/bin/env node\n" + script, { mode: 0o700 });
  return path;
}

it.each(["invalid", "[]", JSON.stringify([item, item]), JSON.stringify([{ ...item, id: 9 }]),
  JSON.stringify([{ ...item, verdict: "unexpected" }])])("rejects invalid replies (%s)", raw => {
  expect(() => parseCodexReview(raw, new Set([7]))).toThrow(/Codex review/);
});

it("distinguishes empty text and a missing executable", async () => {
  const options = { executable: join(dir, "missing") };
  await expect(codexReview([{ ...segments[0], text: "  " }], options)).rejects.toThrow(/transcribe speech/);
  await expect(codexReview(segments, options)).rejects.toThrow(/executable missing/);
});

describe.skipIf(process.platform === "win32")("synthetic executable", () => {
  it("uses stdin and reads the final message", async () => {
    const executable = fake("success", `let data = ""; process.stdin.on("data", c => data += c);
process.stdin.on("end", () => {
  if (!data.includes("synthetic speech") || process.argv.join(" ").includes("synthetic speech")) process.exit(2);
  require("node:fs").writeFileSync(process.argv[process.argv.indexOf("--output-last-message")+1], '${JSON.stringify([item])}');
});`);
    expect(await codexReview(segments, { executable })).toEqual([item]);
  });

  it("reports authentication without leaking stderr", async () => {
    const executable = fake("auth", 'console.error("401 Unauthorized private-message"); process.exit(1);');
    await expect(codexReview(segments, { executable })).rejects.toThrow(/^Codex review: authentication failed; run codex login$/);
  });

  it("stops a hanging process on timeout or abort", async () => {
    const executable = fake("wait", "setInterval(() => {}, 1000);");
    await expect(codexReview(segments, { executable, timeoutMs: 100 })).rejects.toThrow(/timed out/);
    await expect(codexReview(segments, { executable, signal: AbortSignal.timeout(100) })).rejects.toThrow(/cancelled/);
  });
});
