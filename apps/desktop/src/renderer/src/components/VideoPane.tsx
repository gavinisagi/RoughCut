import {backgroundTail} from "../background-tail";
import {clipDuration,speedParts,toOutput} from "@roughcut/core/pure";
import {loadLayout} from "../presenter-storage";
import {t} from "../interface-language";
import {blocks,insertBackground,bg} from "../background";
import {perform} from "../project-actions";
import {clipEnd} from "@roughcut/core/pure";
import {BackgroundMonitor} from "./BackgroundMonitor";
import {engine} from "../audio/PreviewEngine";
import {project} from "../project";
import {useDismissDetails} from "./useDismissDetails";
import { outputTime, sourceTime } from "../stage-time";
import { PresenterEditor } from "./PresenterEditor";
import { useCallback, useEffect, useRef, useState } from "react";
import { thumbAt, useStore } from "../store";
import { fmtTime } from "../util";

import { SubtitleStyleMenu, useSubtitleStyle } from "./SubtitleStyle";
import { SubtitleOverlay } from "./SubtitleOverlay";

export function VideoPane() {
  const videoUrl = useStore((s) => s.videoUrl);
  const session = useStore((s) => s.session);
  const proxyProgress = useStore((s) => s.proxyProgress);
  const thumbs = useStore((s) => s.thumbs);
  const playhead = useStore((s) => s.playhead);
  const playMode = useStore((s) => s.playMode);
  const plan = useStore((s) => s.plan);
  const tools=useDismissDetails();
  const clips=project(s=>s.clips);
  const loadedClip=useStore(s=>s.installedClipId);
  const currentIndex=clips.findIndex(clip=>clip.id===loadedClip);
  const duration=clipDuration;
  const sourceClock=playMode==="raw"||currentIndex<0;
  const parts=speedParts(plan?.keepSegments??[],clips[currentIndex]?.speeds);
  const rate=sourceClock?1:parts.find(p=>p.start<=playhead&&playhead<p.end)?.rate??1;
  const tail=backgroundTail();
  const backgrounds=project(p=>p.backgrounds);
  const currentTime=tail.time??(sourceClock?playhead:clips.slice(0,currentIndex).reduce((sum,clip)=>sum+duration(clip),0)+toOutput(parts,playhead));
  const mainEnd=clips.reduce((sum,clip)=>sum+duration(clip),0);
  const totalTime=sourceClock&&tail.time===null?session?.media.durationSec??0:Math.max(mainEnd,...backgrounds.filter(b=>!b.disabled).map(clipEnd));
  useEffect(()=>{
    if(tail.time!==null&&(totalTime<=mainEnd||tail.time<mainEnd))backgroundTail.setState({time:null,playing:false});
  },[tail.time,totalTime,mainEnd]);
  useEffect(()=>{
    if(!tail.playing)return;
    let previous=performance.now(),frame=0;
    const advance=(now:number)=>{
      const time=(backgroundTail.getState().time??mainEnd)+(now-previous)/1000;
      previous=now;
      if(time>=totalTime){backgroundTail.setState({time:Math.max(mainEnd,totalTime-1e-7),playing:false});return;}
      backgroundTail.setState({time});frame=requestAnimationFrame(advance);
    };
    frame=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(frame);
  },[tail.playing,mainEnd,totalTime]);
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
  const showComposition=false;
  const playing = playMode !== "idle" || tail.playing;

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
    v.playbackRate=rate;
    if (playing) {
      if (crossedSeam || Math.abs(v.currentTime - mediaTime) > 0.35) v.currentTime = mediaTime;
      if (v.paused) void v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (crossedSeam || Math.abs(v.currentTime - mediaTime) > 0.05) v.currentTime = mediaTime;
    }
  }, [mediaTime,sourceOffset,playing,rate,videoUrl,showComposition]);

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
        {plan&&tail.time!==null&&<div style={{position:"absolute",inset:0,background:"black"}}><BackgroundMonitor mainRate={1} plan={plan} time={0} output={currentTime} playing={tail.playing}/></div>}
        {tail.time===null&&videoUrl&&plan?.input.video&&playMode!=="raw"&&<BackgroundMonitor mainRate={rate} plan={plan} source={videoUrl} time={mediaTime} output={currentTime} playing={playing}/>}
        {!showComposition && showPlaceholder && (
          <div className="video-placeholder">
            {hasVideoTrack ? (
              <>
                <p>{t("源视频为 ")}{session?.media.video?.codec.toUpperCase()}{t("，本机无法直接解码")}</p>
                <p>{t(" 正在生成预览代理 ")}{proxyProgress !== null ? ` ${Math.round(proxyProgress * 100)}%` : ""} …
                </p>
                <p className="dim-note">{t("分析、试听与导出不受影响，可先调参数")}</p>
              </>
            ) : (
              t("无画面（纯音频素材）")
            )}
          </div>
        )}
        {tail.time===null && subtitles && <SubtitleOverlay settings={subtitleSettings} />}
      </div>
      {editing && plan && <PresenterEditor key={plan.input.path} plan={plan}
        selection={selection} source={videoUrl ?? session!.originalVideoUrl!}
        close={() => useStore.setState({presenterOpen:false})}/>}
      <div className="transport">
        <div className="timecode" title={sourceClock?t("原片时间"):t("项目时间")}>
          {sourceClock?t("原片 "):""}{fmtTime(currentTime)}
          <span className="timecode-dim"> / {fmtTime(totalTime)}</span>
        </div>
        <div className="transport-buttons">
          <button className="btn icon" title={t("上一切点 (Alt+←)")} onClick={() => jumpCut(-1)}>
            ⏮
          </button>
          {playing ? (
            <button className="btn icon accent" title={t("停止 (空格)")} onClick={stopPlayback}>
              ⏹
            </button>
          ) : (
            <button
              className="btn icon accent"
              title={t("紧凑预览：按剪辑计划无缝播放 (空格)")}
              onClick={() => playCompact()}
              disabled={!plan}
            >
              ▶
            </button>
          )}
          <button className="btn icon" title={t("下一切点 (Alt+→)")} onClick={() => jumpCut(1)}>
            ⏭
          </button>
        </div>
        <div className="transport-right">
          <button className="btn small mute-button" aria-label={t("静音")} aria-pressed={volume===0} onClick={()=>changeVolume(volume?0:lastVolume.current)}><svg aria-hidden="true" width="17" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 9h4l5-4v14l-5-4H3z"/>{volume?<path d="M15 8a6 6 0 010 8m3-11a10 10 0 010 14"/>:<path d="m16 9 6 6m0-6-6 6"/>}</svg></button>
          <input type="range" min="0" max="1" step=".01" aria-label={t("预览音量")} value={volume} onChange={e=>changeVolume(Number(e.target.value))}/>
          <button className="btn small" aria-label={t("全屏监看")} onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void frameRef.current?.parentElement?.requestFullscreen();}} title={t("全屏监看")}>⛶</button>
          <SubtitleStyleMenu settings={subtitleSettings} />
          <details ref={tools} className="monitor-options stage-menu"><summary className="btn small">{t("更多")}</summary><div>
        {hasVideoTrack && plan && <button className="btn small" onClick={()=>{stopPlayback();const b=blocks().find(v=>currentTime>=v.start&&currentTime<clipEnd(v));if(b)bg.setState({selected:b.id});else perform(insertBackground(currentTime));}}>{t("画面编排")}</button>}
        {hasVideoTrack && plan && loadLayout(plan,true).clips.length ? <button className="btn small" onClick={()=>{stopPlayback();useStore.setState({presenterOpen:true});}}>{t("高级编排与定格")}</button>:null}
          <button className="btn small" aria-pressed={subtitles} disabled={!plan}
            title={plan?.transcript ? t("显示或隐藏预览字幕") : t("先在 AI 剪辑中生成字幕")}
            onClick={() => {
              if (!plan?.transcript) { setActiveTab("review"); return; }
              setSubtitles(!subtitles);
            }}>{tail.time===null && subtitles && plan?.transcript ? t("隐藏字幕") : t("显示字幕")}</button>
          <button
            className="btn small"
            onClick={() => (playMode === "raw" ? stopPlayback() : playRaw())}
            title={t("播放未剪辑的原始素材")}
          >
            {playMode === "raw" ? t("停止原片") : t("播放原片")}
          </button>
          <span className={`mode-chip ${playMode}`}>
            {playMode === "compact"
              ? t("紧凑预览中")
              : playMode === "cut"
                ? t("切点试听中")
                : playMode === "raw"
                  ? t("原片播放中")
                  : t("就绪")}
          </span></div></details>
        </div>
      </div>
    </section>
  );
}
