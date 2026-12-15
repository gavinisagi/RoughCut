import createVad, { VADMode, VADEvent } from "@ozymandiasthegreat/vad";
import { setImmediate } from "node:timers/promises";
import { ANALYSIS_SAMPLE_RATE, HOP_SEC } from "@roughcut/core";

// One stateful detector per recording. Never share noise adaptation between clips.
export async function voiceFrames(pcm: Buffer, load = createVad): Promise<Uint8Array | undefined> {
  const size = ANALYSIS_SAMPLE_RATE * HOP_SEC;
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1);
  const flags = new Uint8Array(Math.ceil(samples.length / size));
  try {
    const Detector = await load();
    const detector = new Detector(VADMode.LOW_BITRATE, ANALYSIS_SAMPLE_RATE);
    try {
      // The WASM wrapper copies the entire backing buffer of every frame.
      const frame = new Int16Array(size);
      for (let i = 0; i < flags.length; i++) {
        if (i && i % 2000 === 0) await setImmediate();
        const from = i * size;
        if (from + size > samples.length) frame.fill(0);
        frame.set(samples.subarray(from, from + size));
        const result = detector.processFrame(frame);
        if (result === VADEvent.ERROR) return undefined;
        flags[i] = result;
      }
    } finally {
      detector.destroy();
    }
    return flags;
  } catch {
    // Manual threshold editing remains available even without WASM support.
    return undefined;
  }
}
