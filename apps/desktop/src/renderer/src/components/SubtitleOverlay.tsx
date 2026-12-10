import {speedParts,toOutput,clipDuration} from "@roughcut/core/pure";
import {project} from "../project";
import {projectCues,clipCues,displayCues} from "../project-captions";
import {clipStart} from "../presenter-storage";
import { timelineCues } from "@roughcut/core/pure";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";

import type { useSubtitleStyle } from "./SubtitleStyle";

import {pagesFor} from "./caption-render";

export function SubtitleOverlay({ settings }: { settings: ReturnType<typeof useSubtitleStyle> }) {
  const { style, family, weight } = settings;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const media = useStore(s => s.session?.media.video);
  const plan = useStore(s => s.plan);
  const playhead = useStore(s => s.playhead);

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
  const {clips,captionChanges}=project();
  const selected=useStore(s=>s.installedClipId);
  const active=clips.find(c=>c.id===selected);
  const time=toOutput(speedParts(plan?.keepSegments??[],active?.speeds),playhead);
  const cues=useMemo(()=>{
    if(!plan)return [];
    if(selected)return displayCues(clipCues(projectCues(clips,captionChanges),clipStart(clips,selected),clipDuration(active)));
    return timelineCues(plan).map(c=>({...c,start:c.outputStart,end:c.outputEnd}));
  },[plan,clips,selected,captionChanges]);
  const cue=cues.find(c=>c.start<=time && time<c.end);
  const text=cue?.text??"";
  const pages = useMemo(() => w ? pagesFor(text, w * 0.86, font) : [], [text, w, font]);
  const fraction = cue ? (time - cue.start) / (cue.end - cue.start) : 0;
  let offset = fraction * pages.reduce((n, p) => n + p.length, 0);
  const page = pages.find(p => (offset -= p.length) < 0);
  return <div ref={box} className="subtitle-overlay" data-caption-render={JSON.stringify({style,family,weight,w,h,size})}>
    {page && <span style={{ bottom: (height - h) / 2 + h * 0.07, fontSize: size, fontFamily: family, fontWeight: weight, color: style.color, WebkitTextStroke: style.outline ? undefined : "0", background: style.plate ? "rgba(12,12,12,.72)" : undefined, padding: style.plate ? "0 .22em" : undefined }}>{page}</span>}
  </div>;
}
