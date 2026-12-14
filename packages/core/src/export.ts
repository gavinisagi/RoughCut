import {originalParts,speedParts,toOutput,validateSpeeds} from "./speed.js";
import {timelineCues} from "./timeline-captions.js";
import { renderCaptionSrt,subtitleDocument } from "./caption-srt.js";
import { validateLayout } from "./presenter.js";
import { packedVideo } from "./presenter-graph.js";
import {preparePresenterGraph} from "./presenter-export.js";
/**
 * CutPlan -> exported media via ffmpeg trim/atrim + concat.
 * The filtergraph is always written to a temp file and passed with
 * -filter_complex_script (contract: Windows command-line length limit).
 * Precise cutting requires re-encoding (contract: never stream-copy cuts).
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { probeMedia, runFfmpeg } from "./ffmpeg.js";
import type { CutPlan, CutReport, ExportOptions, ExportResult } from "./types.js";

/** Build the filtergraph text for the kept segments. */
export function buildFilterScript(
  keepSegments: [number, number][],
  opts: { video: boolean; audio: boolean; rates?:number[]; seamCurves?: [number,number][][] },
): string {
  if (keepSegments.length === 0) throw new Error("Nothing to keep: keepSegments is empty");
  if (!opts.video && !opts.audio) throw new Error("At least one of video/audio required");

  const lines: string[] = [];
  const concatInputs: string[] = [];
  keepSegments.forEach(([s, e], i) => {
    const rate=opts.rates?.[i]??1;
    if (opts.video) {
      lines.push(`[0:v]trim=start=${fmt(s)}:end=${fmt(e)},setpts=${rate===1?"PTS-STARTPTS":`(PTS-STARTPTS)/${rate}`}[v${i}]`);
    }
    if (opts.audio) {
      const points=opts.seamCurves?.[i]??[];
      let expr="1";
      if(points.length){
        if(points.some(([t,g])=>!Number.isFinite(t)||!Number.isFinite(g)||g<0||g>1))throw Error("Invalid seam envelope");
        expr=String(points.at(-1)![1]);
        for(let j=points.length-1;j>0;j--){
          const [a,v]=points[j-1],[b,w]=points[j];
          if(b>a)expr=`if(lt(t,${b}),${v}+(${w-v})*(t-${a})/${b-a},${expr})`;
        }
        expr=`if(lt(t,${points[0][0]}),1,${expr})`;
      }
      const gain=points.length?`,aeval=exprs='val(ch)*(${expr})':c=same`:"";
      const tempo=rate===1?"":(rate<.5?",atempo=0.5,atempo=0.5":rate>2?",atempo=2,atempo=2":`,atempo=${rate}`)+`,apad,atrim=duration=${(e-s)/rate}`;
      lines.push(`[0:a]atrim=start=${fmt(s)}:end=${fmt(e)},asetpts=PTS-STARTPTS${gain}${tempo}[a${i}]`);
    }
    concatInputs.push(
      opts.video && opts.audio ? `[v${i}][a${i}]` : opts.video ? `[v${i}]` : `[a${i}]`,
    );
  });
  const n = keepSegments.length;
  const v = opts.video ? 1 : 0;
  const a = opts.audio ? 1 : 0;
  const outs = `${opts.video ? "[vout]" : ""}${opts.audio ? "[aout]" : ""}`;
  lines.push(`${concatInputs.join("")}concat=n=${n}:v=${v}:a=${a}${outs}`);
  return lines.join(";\n");
}

function fmt(sec: number): string {
  return sec.toFixed(6).replace(/(\.\d{3}\d*?)0+$/, "$1");
}

/** Encoder flags for an audio output, chosen by file extension. */
function audioCodecArgs(path: string, bitrate?: string): string[] {
  const lower = path.toLowerCase();
  if (lower.endsWith(".wav")) return ["-c:a", "pcm_s16le"];
  if (lower.endsWith(".flac")) return ["-c:a", "flac"];
  if (lower.endsWith(".mp3")) return ["-c:a", "libmp3lame", "-b:a", bitrate ?? "192k"];
  return ["-c:a", "aac", "-b:a", bitrate ?? "192k"];
}

/** True when the path names a container that cannot carry video. */
export function isAudioOnlyPath(path: string): boolean {
  return /[.](wav|flac|mp3|m4a|aac|ogg|opus)$/i.test(path);
}

/** Execute the export described by plan + options. */

export async function exportCut(plan: CutPlan, opts: ExportOptions, trackFormat?:{width:number;height:number}): Promise<ExportResult> {
  const started = Date.now();
  const stage=plan.confirmedStage;
  const input=stage?.originalMedia??plan.input;
  if(opts.speeds)validateSpeeds(opts.speeds);
  const parts=originalParts(plan,plan.keepSegments,opts.speeds);
  // Seek before a late first cut instead of decoding minutes of discarded 4K
  // footage. A short preroll keeps the exact cut with the trim filters.
  const seek=Math.max(0,Math.floor(parts[0]?.start??0)-1);
  const inputArgs=seek?["-ss",String(seek),"-i",input.path]:["-i",input.path];
  const keepSegments=parts.map((p):[number,number]=>[p.start-seek,p.end-seek]);
  const rates=parts.map(p=>p.rate);
  if ([opts.output,opts.audioOutput].some(path=>path && resolve(path)===resolve(input.path))) throw Error("请选择与原素材不同的输出文件");
  if (!opts.output && !opts.audioOutput) {
    throw new Error("Provide output and/or audioOutput");
  }
  const hasVideo = Boolean(input.video);
  const hasAudio = Boolean(input.audio);
  if (!hasAudio) throw new Error("Input has no audio track; nothing to cut by");
  const expected = toOutput(parts);

  const tmp = mkdtempSync(join(tmpdir(), "roughcut-"));
  try {
    if (opts.output) {
      const streamVideo=hasVideo&&parts.length>=8&&rates.every(rate=>rate===1);
      const audioAndCuts=buildFilterScript(keepSegments,{video:hasVideo&&!streamVideo,audio:true,rates,seamCurves:opts.seamCurves});
      const script=streamVideo?audioAndCuts+";\n[0:v]"+packedVideo(keepSegments)+"[vout]":audioAndCuts;
      const scriptPath = join(tmp, "graph.txt");
      const layout = opts.presenter;
      const compose = layout?.mode === "circle" && layout.clips.length && input.video;
      if (compose && layout) {
        validateLayout(layout, expected);
        const targets = [opts.output, opts.audioOutput].filter((p): p is string => !!p).map(p => resolve(p));
        if (layout.clips.some(c => targets.includes(resolve(c.path)))) {
          throw Error("请选择与主画面素材不同的导出路径");
        }
      }
      const graph = compose ? await preparePresenterGraph(layout!, compose, expected) : null;
      const images = hasVideo ? opts.captionImages ?? [] : [];
      let videoLabel = graph ? "[composed]" : "[vout]";
      let filters = graph ? script + ";\n" + graph.script : script;
      const overlayArgs: string[] = [];
      if (images.length) {
        // Concatenated stills have explicit durations. Reuse an invisible copy
        // of the first frame during gaps, masking it with the overlay enable flag.
        // Stretch manifest timestamps before concat quantizes them to the PNG timebase.
        const fps = trackFormat ? 30 : input.video?.fps || 30;
        // Framesync and the visibility expression must see the frame grid
        // that will actually be encoded.
        filters += `;\n${videoLabel}fps=${fps}:start_time=0[caption-base]`;
        videoLabel = "[caption-base]";
        const timeScale = 100;
        const entries: string[] = ["ffconcat version 1.0"];
        const append = (file:string,duration:number) => {
          if (duration>0) entries.push("file "+file,"duration "+(duration*timeScale).toFixed(6));
        };
        let cursor = 0;
        const ranges: [number,number][] = [];
        for (const [i,image] of images.entries()) {
          const name="caption-"+i+".png";
          writeFileSync(join(tmp,name),Buffer.from(image.png,"base64"));
          append(name,image.start-cursor);
          append(name,image.end-Math.max(cursor,image.start));
          cursor=Math.max(cursor,image.end);
          const prev=ranges[ranges.length-1];
          if (prev && image.start<=prev[1]+0.000001) prev[1]=Math.max(prev[1],image.end);
          else ranges.push([image.start,image.end]);
        }
        entries.push("file caption-"+(images.length-1)+".png");
        const manifest=join(tmp,"captions.ffconcat");
        writeFileSync(manifest,entries.join("\n")+"\n");
        overlayArgs.push("-f","concat","-safe","0","-i",manifest);
        const enable=ranges.map(([a,b])=>"gte(t,"+a+")*lt(t,"+b+")").join("+");
        filters+=";\n["+(1+(graph?.inputCount??0))+":v]settb=1/1000000,setpts=PTS/"+timeScale+",fps="+fps+":round=up:start_time=0[caption-layer];\n"+videoLabel+"[caption-layer]overlay=x=0:y=H-h:eof_action=repeat:enable='"+enable+"'[captioned]";
        videoLabel="[captioned]";
      }
      if(trackFormat&&hasVideo){
        const {width,height}=trackFormat;
        filters+=`;\n${videoLabel}scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1${images.length ? "" : ",fps=30"}[track-video]`;
        videoLabel="[track-video]";
      }
      writeFileSync(scriptPath,filters,"utf8");
      const captionParts=speedParts(plan.keepSegments,opts.speeds);
      const captions = opts.captionImages === undefined && hasVideo && opts.output.toLowerCase().endsWith(".mp4") ? (opts.speeds?.length ? subtitleDocument(timelineCues(plan).map(c=>({text:c.text,start:toOutput(captionParts,c.start),end:toOutput(captionParts,c.end)}))).text : renderCaptionSrt(plan)) : "";
      const subtitlePath = join(tmp,"captions.srt");
      if (captions) writeFileSync(subtitlePath,captions,"utf8");
      // Each frame-thread can retain multiple 4K surfaces. Bound concurrency
      // for large compositions instead of scaling buffers with host CPU count.
      const largeGraph=!!graph&&!!input.video&&input.video.width*input.video.height>=3840*2160;
      const args = [
        "-v", "error", "-stats",
        ...(largeGraph?["-filter_complex_threads","4","-threads","4"]:[]),
        opts.overwrite === false ? "-n" : "-y",
        ...inputArgs, ...(graph?.args ?? []), ...overlayArgs,
        ...(captions ? ["-c:s","text","-i",subtitlePath] : []),
        "-filter_complex_script", scriptPath,
      ];
      if (hasVideo) {
        args.push(
          "-map", videoLabel,
          "-c:v", "libx264",
          ...(largeGraph?["-threads","8"]:[]),
          "-crf", String(opts.crf ?? 18),
          "-preset", opts.preset ?? "veryfast",
          "-pix_fmt", "yuv420p",
        );
      }
      // Audio-only inputs write a real audio file: pick the codec by extension.
      args.push(
        "-map", "[aout]",
        ...audioCodecArgs(hasVideo ? ".m4a" : opts.output, opts.audioBitrate),
      );
      if (captions) args.push("-map", (1 + (graph?.inputCount??0)) + ":s:0", "-c:s","mov_text","-disposition:s:0","default");
      if (hasVideo) args.push("-movflags", "+faststart");
      if(trackFormat)args.push("-ar","48000","-ac","2");
      if(trackFormat||opts.speeds?.length)args.push("-t",String(expected));
      args.push(opts.output);

      await runFfmpeg(args, {
        expectedDurationSec: expected,
        onProgress: opts.onProgress
          ? (r) => opts.onProgress!(opts.audioOutput ? r * 0.9 : r)
          : undefined,
      });
    }

    if (opts.audioOutput) {
      const script = buildFilterScript(keepSegments, { video: false, audio: true,rates, seamCurves:opts.seamCurves });
      const scriptPath = join(tmp, "graph-audio.txt");
      writeFileSync(scriptPath, script, "utf8");
      const codecArgs = audioCodecArgs(opts.audioOutput, opts.audioBitrate);
      await runFfmpeg(
        [
          "-v", "error", "-stats",
          opts.overwrite === false ? "-n" : "-y",
          ...inputArgs,
          "-filter_complex_script", scriptPath,
          "-map", "[aout]",
          ...codecArgs,
          opts.audioOutput,
        ],
        {
          expectedDurationSec: expected,
          onProgress: opts.onProgress
            ? (r) => opts.onProgress!(opts.output ? 0.9 + r * 0.1 : r)
            : undefined,
        },
      );
    }

    let outputDurationSec: number | null = null;
    const primary = opts.output ?? opts.audioOutput;
    if (primary) {
      try {
        outputDurationSec = (await probeMedia(primary)).durationSec;
      } catch {
        outputDurationSec = null;
      }
    }

    return {
      output: opts.output ?? null,
      audioOutput: opts.audioOutput ?? null,
      outputDurationSec,
      elapsedMs: Date.now() - started,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Assemble the report written next to exports. */
export function buildReport(plan: CutPlan, result: ExportResult): CutReport {
  return {
    ...plan,
    export: {
      output: result.output,
      audioOutput: result.audioOutput,
      outputDurationSec: result.outputDurationSec,
      expectedDurationSec: plan.stats.outputDuration,
      elapsedMs: result.elapsedMs,
    },
  };
}
