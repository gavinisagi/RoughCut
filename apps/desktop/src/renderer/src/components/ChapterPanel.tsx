import {useMemo, useState} from "react";
import {clipDuration, speedParts, toSource} from "@roughcut/core/pure";
import {cancelChapters, chapterJob, runChapters} from "../chapter-job";
import {chapterInput} from "../chapter-snapshot";
import {statusText, t} from "../interface-language";
import {project} from "../project";
import {selectClip} from "../project-actions";
import {useStore} from "../store";

function timestamp(seconds: number) {
  const total = Math.floor(seconds);
  const fields = total >= 3600 ? [Math.floor(total / 3600)] : [];
  fields.push(Math.floor(total / 60) % 60, total % 60);
  return fields.map(field => String(field).padStart(2, "0")).join(":");
}

export function ChapterPanel({disabled}: {disabled: boolean}) {
  const clips = project(p => p.clips);
  const captionChanges = project(p => p.captionChanges);
  const record = project(p => p.chapterRecord);
  const {phase, error} = chapterJob();
  const [copiedRecord, setCopiedRecord] = useState<typeof record>();
  const [selected, setSelected] = useState<number>();
  const [actionError, setActionError] = useState("");
  const input = useMemo(() => chapterInput({clips, captionChanges}), [clips, captionChanges]);
  const fingerprint = useMemo(() => window.roughcut.chapterFingerprint(input), [input]);
  const running = phase === "running";
  const current = record?.fingerprint === fingerprint;
  const rows = record?.chapters ?? [];
  const usable = current && !running && rows.length > 0;

  function currentlyValid() {
    const now = project.getState();
    return now.chapterRecord === record &&
      window.roughcut.chapterFingerprint(chapterInput(now)) === fingerprint;
  }

  async function jump(start: number) {
    if (!usable || !currentlyValid()) return;
    let offset = start;
    const clip = clips.find(clip => {
      const duration = clipDuration(clip);
      if (offset < duration) return true;
      offset -= duration;
      return false;
    });
    if (!clip?.plan) return;
    setActionError("");
    try {
      await selectClip(clip.id);
      if (currentlyValid() && useStore.getState().installedClipId === clip.id) {
        useStore.getState().seek(toSource(speedParts(clip.plan.keepSegments, clip.speeds), offset));
        setSelected(start);
      }
    } catch (error) {
      setActionError(String(error));
    }
  }

  async function copy() {
    if (!usable || !currentlyValid()) return;
    setActionError("");
    try {
      await window.roughcut.copyChapterText(rows.map(chapter =>
        timestamp(chapter.start) + " " + chapter.title + "\n" + chapter.summary).join("\n\n"));
      setCopiedRecord(record);
    } catch (error) {
      setActionError(String(error));
    }
  }

  return <section className="chapter-panel" aria-label={t("章节")}>
    <header>
      <span>{t("主轨道")} · Codex</span>
      <button className="btn small" disabled={!usable} onClick={() => void copy()}>
        {usable && copiedRecord === record ? t("已复制") : t("复制章节")}
      </button>
    </header>
    <div className="chapter-status" aria-live="polite">
      {running && <p>{t("正在分析章节…")}</p>}
      {!running && !input.rows.length && <p>{t("暂无可用字幕")}</p>}
      {!running && current && !rows.length && input.rows.length > 0 && <p>{t("内容不足以分章")}</p>}
      {!running && ((record && !current) || phase === "stale") && <p>{t("章节已过期，请重新分析")}</p>}
      {phase === "cancelled" && <p>{t("章节分析已取消")}</p>}
      {phase === "failed" && <p role="alert">{t("章节分析失败")} · {statusText(error)}</p>}
      {actionError && <p role="alert">{statusText(actionError)}</p>}
    </div>
    {!!rows.length && <ol className="chapter-rows">
      {rows.map(chapter => <li key={chapter.start}>
        <button disabled={!usable || disabled} aria-pressed={usable && selected === chapter.start}
          onClick={() => void jump(chapter.start)}>
          <time className="mono">{timestamp(chapter.start)}</time>
          <span><strong>{chapter.title}</strong><small>{chapter.summary}</small></span>
        </button>
      </li>)}
    </ol>}
    <footer>
      {running ? <button className="btn small" onClick={cancelChapters}>{t("取消")}</button> :
        <button className="btn small primary" disabled={disabled || !input.rows.length} onClick={() => {
          setActionError("");
          setSelected(undefined);
          void runChapters();
        }}>{record || phase !== "idle" ? t("重新分析章节") : t("分析章节")}</button>}
    </footer>
  </section>;
}
