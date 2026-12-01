import { selectTranscriptRange } from "./transcript-selection";
import { useEffect, useRef, useState } from "react";
import { llmConfigOf, useStore } from "../store";
import { fmtTime } from "../util";

import policy from "../../../../../../docs/policies/semantic-edit-v1.md?raw";

type Filter = "all" | "candidates";

export function ReviewPanel() {
  const plan = useStore((s) => s.plan);
  const asrBusy = useStore((s) => s.asrBusy);
  const asrProgress = useStore((s) => s.asrProgress);
  const asrError = useStore((s) => s.asrError);
  const settings = useStore((s) => s.settings);
  const runTranscribe = useStore((s) => s.runTranscribe);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  const [whisperOk, setWhisperOk] = useState<boolean | null>(null);
  useEffect(() => {
    void window.roughcut.asrAvailable(settings.whisperCli || undefined).then(setWhisperOk);
  }, [settings.whisperCli]);

  const transcript = plan?.transcript;

  if (!transcript) {
    return (
      <div className="review-panel">
        <div className="panel card">
          <h3 className="card-title">1 · 本地转录</h3>
          <p className="param-note">
            先用 Whisper 生成带时间戳的转录，再用所选大模型分析可精简的短语。
          </p>
          {whisperOk === false && (
            <p className="review-warn">
              未找到 whisper-cli。请安装 whisper.cpp（推荐解压到 ~\tools\whisper\bin，模型放
              ~\tools\whisper\models 可被自动发现），或在下方设置里直接填 whisper-cli 路径。
            </p>
          )}
          {asrBusy === "transcribe" ? (
            <div className="progress">
              <div className="progress-bar" style={{ width: `${Math.round(asrProgress * 100)}%` }} />
              <span className="progress-text mono">{`转录中 ${Math.round(asrProgress * 100)}%`}</span>
            </div>
          ) : (
            <button
              className="btn primary wide"
              disabled={!plan || whisperOk === false || asrBusy !== null}
              onClick={() => void runTranscribe()}
            >
              🎙 开始转录
            </button>
          )}
          <button className="btn small settings-link" onClick={() => setSettingsOpen(true)}>
            转录 / LLM 设置…
          </button>
        </div>
        {asrError && <div className="banner error small">{asrError}</div>}
      </div>
    );
  }

  return <SegmentReview />;
}

function fmtClock(sec: number): string {
  const ms = Math.round(sec * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

function SegmentReview() {
  const plan = useStore((s) => s.plan);
  const asrBusy = useStore((s) => s.asrBusy);
  const asrError = useStore((s) => s.asrError);
  const settings = useStore((s) => s.settings);
  const playhead = useStore((s) => s.playhead);
  const playMode = useStore((s) => s.playMode);
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);
  const runReview = useStore((s) => s.runReview);
  const toggleSegmentDropped = useStore((s) => s.toggleSegmentDropped);

  const playSegment = useStore((s) => s.playSegment);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  const progress = useStore(s => s.reviewProgress);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (asrBusy !== "review") return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [asrBusy]);
  const [filter, setFilter] = useState<Filter>("candidates");
  const listRef = useRef<HTMLDivElement>(null);
  const transcript = plan!.transcript!;
  const llm = llmConfigOf(settings);
  const segments = transcript.segments;
  const candidates = segments.filter(s => s.dropped || s.verdict === "drop" || s.verdict === "review");
  const applied = candidates.filter(s => s.dropped);
  const visible = filter === "all" || !transcript.reviewedBy ? segments : candidates;

  const playingId =
    playMode !== "idle"
      ? segments.find((s) => !s.timingUnavailable && playhead >= s.start && playhead < s.end)?.id ?? null
      : null;

  // Keep the playing row in view while auditioning.
  useEffect(() => {
    if (playingId === null) return;
    listRef.current
      ?.querySelector(`[data-seg="${playingId}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [playingId]);

  return (
    <div className="review-panel">
      <div className="panel review-toolbar">
        <div className="review-meta-row">1 · 已转录 {segments.length} 段</div>
        <div className="semantic-heading"><h3>2 · 语义分析</h3><span>{llm === "codex" ? "Codex" : llm?.model || "尚未配置模型"}</span></div>
        <details><summary>{policy.split("\n")[0].replace(/^# /,"")}</summary><div style={{whiteSpace:"pre-wrap",maxHeight:180,overflowY:"auto"}}>{policy.split("\n").slice(1).join("\n").trim().replace(/^## /gm,"")}</div></details>
        {asrBusy === "review" && progress && <p role="status">{progress.stage} · 已完成 {progress.done}/{progress.total} {progress.stage === "模型分析" ? "批" : "处"} · 本步已用 {Math.max(0,Math.floor((now-progress.since)/1000))} 秒</p>}
        <button className="btn primary wide" disabled={!!asrBusy || !segments.length}
          onClick={() => llm ? void runReview() : setSettingsOpen(true)}>
          {asrBusy ? "正在分析并复核切口…" : !llm ? "配置语义分析模型" : asrError ? "重试语义分析" : transcript.reviewedBy ? "重新分析" : "开始语义分析"}
        </button>
        {transcript.reviewedBy && <>
          <p className="param-note">已剪 {applied.length} 处 · 取消勾选可恢复原音 · 待试听 {candidates.filter(s => !s.dropped && s.verdict === "review").length} 处</p>
          <div className="seg-filter">
            <button className={`seg-filter-btn ${filter === "candidates" ? "active" : ""}`} onClick={() => setFilter("candidates")}>精简候选 {candidates.length}</button>
            <button className={`seg-filter-btn ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>完整转录 {segments.length}</button>
          </div>
        </>}
      </div>
      <div className="segment-list" ref={listRef} onMouseUp={() => selectTranscriptRange(segments)}>
        {visible.map((seg) => {
          const empty = !seg.text;
          const recommended = seg.verdict === "drop" && !seg.dropped;
          const expanded = selectedSegmentId === seg.id && !empty;
          const cls = [
            "seg-row",
            empty ? "empty" : "",
            recommended ? "recommended" : "",
            seg.dropped ? "dropped" : "",
            playingId === seg.id ? "playing" : "",
            expanded ? "expanded" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={seg.id}
              data-seg={seg.id}
              className={cls}
              title={expanded ? undefined : "点击试听并展开"}
              onClick={() => { if (!window.getSelection()?.toString()) playSegment(seg.id, seg.dropped); }}
            >
              <div className="seg-line">
                <input
                  type="checkbox"
                  disabled={!!asrBusy || seg.timingUnavailable || (!!seg.alignment && !seg.dropped && selectedSegmentId !== seg.id)}
                  checked={seg.dropped}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSegmentDropped(seg.id)}
                  title={seg.dropped ? "恢复此段" : "删除此段"}
                />
                <span className="seg-idx mono">{seg.id}</span>
                <span tabIndex={0} data-exact={seg.timingUnavailable ? "时间不可用" : fmtClock(seg.start) + " – " + fmtClock(seg.end)} className="seg-time mono" title={fmtClock(seg.start) + "–" + fmtClock(seg.end)}>{seg.timingUnavailable ? "时间不可用" : fmtTime(seg.start) + " – " + fmtTime(seg.end)}</span>
                <span className="seg-text">{seg.text ?? "无文本"}</span>
                <button
                  className="seg-play"
                  disabled={seg.timingUnavailable}
                  title={seg.dropped ? "试听剪后接缝" : "试听原音"}
                  onClick={(e) => {
                    e.stopPropagation();
                    playSegment(seg.id, seg.dropped);
                  }}
                >
                  ▶
                </button>
              </div>
              {expanded && (
                <div className="seg-detail" onClick={(e) => e.stopPropagation()}>
                  <p className="seg-reason">{seg.dropped ? "已采用 · 取消勾选可恢复" : seg.verdict === "drop" ? "已核验 · 可采用" : seg.verdict === "review" ? "待试听 · 默认保留" : "保留"}</p>
                  {(seg.verdict === "drop" || seg.verdict === "review") && <p className="seg-reason">
                    前文：{segments[segments.indexOf(seg)-1]?.text || "片头"}<br/>
                    后文：{segments[segments.indexOf(seg)+1]?.text || "片尾"}
                  </p>}
                  {seg.alignment && <p className="seg-reason">{seg.alignment}{seg.paraStart != null && seg.paraEnd != null && ` · Paraformer ${fmtClock(seg.paraStart)}–${fmtClock(seg.paraEnd)}`}</p>}
                  {!seg.timingUnavailable && <button className="btn small" onClick={() => playSegment(seg.id, true)}>试听删后接缝</button>}
                  {seg.dropped && <button className="btn small" onClick={() => playSegment(seg.id)}>对照原音</button>}
                  {seg.reason && <p className="seg-reason">AI：{seg.reason}</p>}
                  {!seg.timingUnavailable && <div className="seg-detail-meta mono">
                    {fmtClock(seg.start)} – {fmtClock(seg.end)} · {(seg.end - seg.start).toFixed(1)}s
                  </div>}
                </div>
              )}
            </div>
          );
        })}
        {visible.length === 0 && <p className="seg-empty-hint">当前筛选下没有段落</p>}
      </div>

      {asrError && <div className="banner error small">{asrError}</div>}
      {!llm && (
        <button className="btn small settings-link" onClick={() => setSettingsOpen(true)}>
          语义模型设置…
        </button>
      )}
    </div>
  );
}
