import {engine} from "../audio/PreviewEngine";
import {project} from "../project";
import {useDismissDetails} from "./useDismissDetails";
import { clipEnd, type VisualClip } from "@roughcut/core/pure";
import { PresenterCanvas } from "./PresenterCanvas";
import { outputTime, sourceTime } from "../stage-time";
import { ComposedPlayer } from "./ComposedPlayer";
import { loadLayout } from "../presenter-storage";
import { PresenterEditor } from "./PresenterEditor";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { thumbAt, useStore } from "../store";
import { fmtTime } from "../util";

import { SubtitleStyleMenu, useSubtitleStyle } from "./SubtitleStyle";
import { SubtitleOverlay } from "./SubtitleOverlay";

function backgroundTime(clip:VisualClip, output:number) {
  let time = clip.from + output - clip.start + (clip.offset ?? 0);
  for (const hold of [...clip.holds].sort((a,b)=>a.at-b.at)) {
    if (time <= hold.at) break;
    if (time < hold.at + hold.extra) return hold.at;
    time -= hold.extra;
  }
  return Math.min(time,clip.to);
}

export function VideoPane() {
  const videoUrl = useStore((s) => s.videoUrl);
  const session = useStore((s) => s.session);
  const proxyProgress = useStore((s) => s.proxyProgress);
  const thumbs = useStore((s) => s.thumbs);
  const playhead = useStore((s) => s.playhead);
  const playMode = useStore((s) => s.playMode);
  const plan = useStore((s) => s.plan);
  const tools=useDismissDetails();
  const {clips,selected}=project();
  const currentIndex=clips.findIndex(clip=>clip.id===selected);
  const duration=(clip:typeof clips[number])=>clip.plan?.stats.outputDuration??0;
  const sourceClock=playMode==="raw"||currentIndex<0;
  const currentTime=sourceClock?playhead:clips.slice(0,currentIndex).reduce((sum,clip)=>sum+duration(clip),0)+outputTime(plan?.keepSegments??[],playhead);
  const totalTime=sourceClock?session?.media.durationSec??0:clips.reduce((sum,clip)=>sum+duration(clip),0);
  const [volume,setVolume]=useState(engine.volume);
  const lastVolume=useRef(1);
  function changeVolume(value:number){
    if(value>0)lastVolume.current=value;
    engine.setVolume(value);setVolume(value);
    const composed=frameRef.current?.querySelector<HTMLVideoElement>("video[data-composed-preview]");
    if(composed)composed.volume=value;
  }
  const mediaTime = plan?.confirmedStage ? sourceTime(plan.confirmedStage.sourceKeep,playhead) : playhead;
  const playCompact = useStore((s) => s.playCompact);
  const playRaw = useStore((s) => s.playRaw);
  const stopPlayback = useStore((s) => s.stopPlayback);
  const jumpCut = useStore((s) => s.jumpCut);
  const videoFailed = useStore((s) => s.videoFailed);
  const videoRef = useRef<HTMLVideoElement>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const exitFull=(e:KeyboardEvent)=>{
      if(e.key==="Escape"&&document.fullscreenElement){
        e.preventDefault();e.stopImmediatePropagation();void document.exitFullscreen();
      }
    };
    document.addEventListener("keydown",exitFull,true);
    return ()=>document.removeEventListener("keydown",exitFull,true);
  },[]);
  const subtitleSettings = useSubtitleStyle();
  const [subtitles, setSubtitles] = useState(true);
  const setActiveTab = useStore(s => s.setActiveTab);
  const editing = useStore(s => s.presenterOpen);
  const selection = useStore(s => s.selection);
  const composition = useMemo(() => {
    if (!plan?.input.video) return null;
    const layout = loadLayout(plan);
    if (layout.mode !== "circle" || !layout.clips.length) return null;
    return {layout,key:JSON.stringify([plan.input.path,plan.confirmedStage?.sourceKeep,plan.keepSegments,layout])};
  },[plan,editing,session]);
  const showComposition = !!composition && playMode === "compact";
  const output = plan && composition ? outputTime(plan.keepSegments,playhead) : 0;
  const pausedClip = playMode === "idle" && composition?.layout.clips.find(c=>output>=c.start && output<clipEnd(c));
  const playing = playMode !== "idle";

  // True only while the <video> is showing the frame we asked for. During
  // seeks / loading, the thumbnail canvas underneath provides instant
  // (low-res) feedback — the NLE trick: motion first, fidelity a beat later.
  const [videoLive, setVideoLive] = useState(false);

  const lastOffset = useRef<number | null>(null);
  const sourceOffset = Math.round((mediaTime - playhead) * 1000);
  // The <video> is a muted follower of the audio engine's playhead.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const crossedSeam = lastOffset.current !== sourceOffset;
    lastOffset.current = sourceOffset;
    if (playing) {
      if (crossedSeam || Math.abs(v.currentTime - mediaTime) > 0.35) v.currentTime = mediaTime;
      if (v.paused) void v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (crossedSeam || Math.abs(v.currentTime - mediaTime) > 0.05) v.currentTime = mediaTime;
    }
  }, [mediaTime,sourceOffset,playing,videoUrl,showComposition]);

  // Draw the nearest thumbnail (letterboxed) whenever the playhead moves.
  const drawThumb = useCallback(() => {
    const canvas = thumbCanvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    const bmp = thumbAt(thumbs, mediaTime);
    const dpr = window.devicePixelRatio || 1;
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    if (!bmp) return;
    const scale = Math.min(w / bmp.width, h / bmp.height);
    const dw = bmp.width * scale;
    const dh = bmp.height * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }, [thumbs, mediaTime]);

  useEffect(() => {
    drawThumb();
  }, [drawThumb]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const ro = new ResizeObserver(() => drawThumb());
    ro.observe(frame);
    return () => ro.disconnect();
  }, [drawThumb]);

  const hasVideoTrack = Boolean(session?.media.video);
  const showPlaceholder = !videoUrl && !thumbs;

  return (
    <section className="video-pane panel">
      <div className="video-frame" ref={frameRef}>
        <canvas hidden={showComposition} ref={thumbCanvasRef} className="thumb-canvas" />
        {!showComposition && videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            playsInline
            preload="auto"
            style={{ opacity: videoLive ? 1 : 0 }}
            onLoadStart={() => setVideoLive(false)}
            onLoadedData={() => setVideoLive(true)}
            onSeeking={() => setVideoLive(false)}
            onSeeked={() => setVideoLive(true)}
            onPlaying={() => setVideoLive(true)}
            onError={() => {
              const err = videoRef.current?.error;
              console.error(`[video] error code=${err?.code} msg=${err?.message}`);
              setVideoLive(false);
              videoFailed();
            }}
          />
        )}
        {pausedClip && videoUrl && plan?.input.video && composition && <div style={{position:"absolute",inset:0}}>
          <PresenterCanvas width={plan.input.video.width} height={plan.input.video.height} source={videoUrl}
            time={mediaTime} background={pausedClip} backgroundTime={backgroundTime(pausedClip,output)}
            circle={pausedClip.circle ?? composition.layout.circle}/>
        </div>}
        {showComposition && composition && plan && <ComposedPlayer key={composition.key} plan={plan} layout={composition.layout} visible={showComposition}/>}
        {!showComposition && showPlaceholder && (
          <div className="video-placeholder">
            {hasVideoTrack ? (
              <>
                <p>源视频为 {session?.media.video?.codec.toUpperCase()}，本机无法直接解码</p>
                <p>
                  正在生成预览代理
                  {proxyProgress !== null ? ` ${Math.round(proxyProgress * 100)}%` : ""} …
                </p>
                <p className="dim-note">分析、试听与导出不受影响，可先调参数</p>
              </>
            ) : (
              "无画面（纯音频素材）"
            )}
          </div>
        )}
        {subtitles && <SubtitleOverlay settings={subtitleSettings} />}
      </div>
      {editing && plan && <PresenterEditor key={plan.input.path} plan={plan}
        selection={selection} source={videoUrl ?? session!.originalVideoUrl!}
        close={() => useStore.setState({presenterOpen:false})}/>}
      <div className="transport">
        <div className="timecode" title={sourceClock?"原片时间":"项目时间"}>
          {sourceClock?"原片 ":""}{fmtTime(currentTime)}
          <span className="timecode-dim"> / {fmtTime(totalTime)}</span>
        </div>
        <div className="transport-buttons">
          <button className="btn icon" title="上一切点 (Alt+←)" onClick={() => jumpCut(-1)}>
            ⏮
          </button>
          {playing ? (
            <button className="btn icon accent" title="停止 (空格)" onClick={stopPlayback}>
              ⏹
            </button>
          ) : (
            <button
              className="btn icon accent"
              title="紧凑预览：按剪辑计划无缝播放 (空格)"
              onClick={() => playCompact()}
              disabled={!plan}
            >
              ▶
            </button>
          )}
          <button className="btn icon" title="下一切点 (Alt+→)" onClick={() => jumpCut(1)}>
            ⏭
          </button>
        </div>
        <div className="transport-right">
          <button className="btn small" aria-label="静音" aria-pressed={volume===0} onClick={()=>changeVolume(volume?0:lastVolume.current)}><svg aria-hidden="true" width="17" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 9h4l5-4v14l-5-4H3z"/>{volume?<path d="M15 8a6 6 0 010 8m3-11a10 10 0 010 14"/>:<path d="m16 9 6 6m0-6-6 6"/>}</svg></button>
          <input type="range" min="0" max="1" step=".01" aria-label="预览音量" value={volume} onChange={e=>changeVolume(Number(e.target.value))}/>
          <button className="btn small" aria-label="全屏监看" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void frameRef.current?.parentElement?.requestFullscreen();}} title="全屏监看">⛶</button>
          <SubtitleStyleMenu settings={subtitleSettings} />
          <details ref={tools} className="monitor-options stage-menu"><summary className="btn small">更多</summary><div>
        {hasVideoTrack && plan && <button className="btn small" onClick={() => { stopPlayback(); useStore.setState({presenterOpen:true}); }}>画面编排</button>}
          <button className="btn small" aria-pressed={subtitles} disabled={!plan}
            title={plan?.transcript ? "显示或隐藏预览字幕" : "先在 AI 剪辑中生成字幕"}
            onClick={() => {
              if (!plan?.transcript) { setActiveTab("review"); return; }
              setSubtitles(!subtitles);
            }}>{subtitles && plan?.transcript ? "隐藏字幕" : "显示字幕"}</button>
          <button
            className="btn small"
            onClick={() => (playMode === "raw" ? stopPlayback() : playRaw())}
            title="播放未剪辑的原始素材"
          >
            {playMode === "raw" ? "停止原片" : "播放原片"}
          </button>
          <span className={`mode-chip ${playMode}`}>
            {playMode === "compact"
              ? "紧凑预览中"
              : playMode === "cut"
                ? "切点试听中"
                : playMode === "raw"
                  ? "原片播放中"
                  : "就绪"}
          </span></div></details>
        </div>
      </div>
    </section>
  );
}
