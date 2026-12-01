import { captionText } from "@roughcut/core/pure";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";

import type { useSubtitleStyle } from "./SubtitleStyle";

// Page breaks affect display only. The enclosing ASR interval remains the
// timing authority; proportional sub-pages are not word timestamps.
function pagesFor(text: string, width: number, font: string) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = font;
  const lines: string[] = [];
  let line = "";
  for (const token of text.trim().split(/(\s+|[\p{Script=Han}\p{Punctuation}])/u).filter(Boolean)) {
    if (line && ctx.measureText(line + token).width > width) {
      lines.push(line.trim());
      line = "";
    }
    for (const ch of token) {
      if (line && ctx.measureText(line + ch).width > width) {
        lines.push(line.trim());
        line = "";
      }
      if (line || ch.trim()) line += ch;
    }
  }
  if (line.trim()) lines.push(line.trim());
  const pages = [];
  for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2).join("\n"));
  return pages;
}

export function SubtitleOverlay({ settings }: { settings: ReturnType<typeof useSubtitleStyle> }) {
  const { style, family, weight } = settings;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const media = useStore(s => s.session?.media.video);
  const plan = useStore(s => s.plan);
  const time = useStore(s => s.playhead);
  const compact = useStore(s => s.playMode === "compact");
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
      setHeight(entry.contentRect.height);
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const ratio = media && media.height > 0 ? media.width / media.height : width / (height || 1);
  const w = Math.min(width, height * ratio);
  const h = ratio > 0 ? w / ratio : 0;
  const size = Math.max(10, Math.min(34, w * 0.06, h * 0.065)) * style.scale;
  const font = `${weight} ${size}px ${family}`;
  // The audio engine reports source time even when compact playback skips a cut.
  const cue = plan?.transcript?.segments.find(s => !s.timingUnavailable && s.start <= time && time < s.end);
  const visible = cue && (!compact || (!cue.dropped && plan?.keepSegments.some(
    ([a, b]) => a <= time && time < b
  )));
  const kept = compact && plan?.keepSegments.find(([a,b]) => a <= time && time < b);
  const text = visible ? captionText(cue,kept || undefined) : "";
  const pages = useMemo(() => w ? pagesFor(text, w * 0.86, font) : [], [text, w, font]);
  const fraction = cue ? (time - cue.start) / (cue.end - cue.start) : 0;
  let offset = fraction * pages.reduce((n, p) => n + p.length, 0);
  const page = pages.find(p => (offset -= p.length) < 0);
  return <div ref={box} className="subtitle-overlay">
    {page && <span style={{ bottom: (height - h) / 2 + h * 0.07, fontSize: size, fontFamily: family, fontWeight: weight, color: style.color, WebkitTextStroke: style.outline ? undefined : "0", background: style.plate ? "rgba(12,12,12,.72)" : undefined, padding: style.plate ? "0 .22em" : undefined }}>{page}</span>}
  </div>;
}
