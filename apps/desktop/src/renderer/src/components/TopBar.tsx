import {project} from "../project";
import {addAssets,perform,renderTrack,restoreProject,saveProject} from "../project-actions";
import { useRef } from "react";
import { useStore } from "../store";
import { basename, fmtTime } from "../util";

export function TopBar() {
  const session = useStore((s) => s.session);
  const plan = useStore((s) => s.plan);
  const savePlan = useStore((s) => s.savePlan);
  const setExportState = useStore((s) => s.setExportState);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const loading = useStore((s) => s.loading);

  const {assets,clips}=project();
  const picker = useRef<HTMLInputElement>(null);
  const media = session?.media;
  return (
    <header className="topbar">
      <div className="logo">
        Rough<span className="logo-accent">Cut</span>
      </div>
      <div className="file-info">
        {media ? (
          <>
            <span className="file-name">当前片段 · {basename(plan?.confirmedStage?.original??media.path)}</span>
            <span className="file-meta">
              {media.video ? `${media.video.width}x${media.video.height} · ` : "纯音频 · "}
              {fmtTime(media.durationSec)}
              {media.video ? ` · ${media.video.codec.toUpperCase()}` : ""}
            </span>
          </>
        ) : (
          <span className="file-meta">未导入素材</span>
        )}
      </div>
      <div className="topbar-actions">
        <button className="btn icon" title="设置" onClick={() => setSettingsOpen(true)}>
          ⚙
        </button>
        <button className="btn" onClick={() => perform(addAssets())} disabled={!!loading}>
          导入素材
        </button>
        <input hidden ref={picker} type="file" accept=".json" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ""; if (file) perform(restoreProject(file));
        }}/>
        <button className="btn" disabled={!!loading} onClick={() => picker.current?.click()}>打开计划</button>
        <button className="btn" onClick={() => perform(assets.length||!plan?saveProject():savePlan())} disabled={!!loading}>
          保存计划
        </button>
        <button
          className="btn primary"
          disabled={!!loading || (!plan && !clips.length) || (clips.length>0 && clips.every(c=>!c.plan?.keepSegments.length))}
          onClick={() => (clips.length>1 || (clips.length && !media?.audio)) ? perform(renderTrack(false).then(async path=>{if(path)await window.roughcut.reveal(path);})) : setExportState({ open: true, done: null, error: null, ratio: 0 })}
        >
          {clips.length<=1 && media && !media.video ? "导出音频" : "导出成片"}
        </button>
      </div>
    </header>
  );
}
