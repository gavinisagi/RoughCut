import {batch} from "./batch-edit";
import {BatchPanel} from "./components/BatchPanel";
import {ProjectTrack,ProjectLibrary} from "./components/ProjectTrack";
import {project} from "./project";
import {addAssets,perform} from "./project-actions";
import { useEffect,useState } from "react";
import { useStore } from "./store";
import { TopBar } from "./components/TopBar";

import { TrimWorkspace } from "./components/TrimWorkspace";

import { ExportDialog } from "./components/ExportDialog";
import { SettingsDialog } from "./components/SettingsDialog";

export function App() {
  const multi=batch(s=>s.selection);
  const [dragAssets,setDragAssets]=useState<string[]>([]);
  const hasAssets=project(p=>!!p.assets.length);
  const session = useStore((s) => s.session);
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const dismissError = useStore((s) => s.dismissError);
  const exportOpen = useStore((s) => s.exportState.open);
  const settingsOpen = useStore((s) => s.settingsOpen);

  useEffect(() => {
    const offProxy = window.roughcut.onProxyReady((url,path) => {
      if(useStore.getState().session?.media.path!==path)return;
      useStore.getState().proxyReady(url);
    });
    const offProgress = window.roughcut.onProxyProgress((ratio,path) => {
      if(useStore.getState().session?.media.path!==path)return;
      useStore.getState().setProxyProgress(ratio);
    });
    const offThumbs = window.roughcut.onThumbsReady((thumbs,path) => {
      if(useStore.getState().session?.media.path!==path)return;
      void useStore.getState().thumbsReady(thumbs);
    });
    const offAsr = window.roughcut.onAsrProgress((ratio) => {
      useStore.setState({ asrProgress: ratio });
    });
    const offSmokePlay = window.roughcut.onSmokePlay(() => {
      useStore.getState().playCompact(0);
    });
    const offSmoke = window.roughcut.onSmokeOpen((path, review) => {
      void (async () => {
        const st = () => useStore.getState();
        await st().openPath(path);
        // Wait for the filmstrip so the screenshot exercises the full UI.
        const t0 = Date.now();
        while (st().session?.media.video && !st().thumbs && Date.now() - t0 < 15_000) {
          await new Promise((r) => setTimeout(r, 200));
        }
        if (review) {
          await st().runTranscribe();
          if (st().plan?.transcript) { await st().runProofread(); await st().runReview(); }
        }
        await window.roughcut.smokeDone();
      })();
    });
    return () => {
      offProxy();
      offProgress();
      offThumbs();
      offAsr();
      offSmoke();
      offSmokePlay();
    };
  }, []);

  // Keyboard: space = compact preview / stop, arrows = cut navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".presenter-editor")) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const st = useStore.getState();
      if(batch.getState().selection || st.loading || document.querySelector(".project-dock .modal")) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (st.playMode === "idle") st.playCompact();
        else st.stopPlayback();
      } else if (e.code === "ArrowRight" && e.altKey) {
        st.jumpCut(1);
      } else if (e.code === "ArrowLeft" && e.altKey) {
        st.jumpCut(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <TopBar />
      {error && (
        <div className="banner error">
          <span>{error}</span>
          <button onClick={dismissError}>关闭</button>
        </div>
      )}
      {loading && <div className="banner loading">{loading}</div>}
      <div className="project-workspace">
        <ProjectLibrary onDragAssets={setDragAssets}/>
        {session ? <TrimWorkspace multi={multi}/> : multi ? <BatchPanel ids={multi}/> : hasAssets
          ? <div className="empty-state">从素材库拖入片段，选择轨道片段开始剪辑</div>
          : <EmptyState/>}
      </div>

      <ProjectTrack dragAssets={dragAssets}/>
      {exportOpen && <ExportDialog />}
      {settingsOpen && <SettingsDialog />}
    </div>
  );
}

function EmptyState() {
  const loading = useStore((s) => s.loading);
  return (
    <div
      className="empty-state"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        perform(addAssets(Array.from(e.dataTransfer.files,f=>window.roughcut.getPathForFile(f))));
      }}
    >
      <div className="empty-card">
        <div className="empty-logo">RoughCut</div>
        <p className="empty-sub">口播视频一键粗剪 — 自动把停顿收紧到目标节奏</p>
        <button className="btn primary big" onClick={() => perform(addAssets())} disabled={!!loading}>
          导入素材
        </button>
        <p className="empty-hint">或将视频文件拖拽到此处 · 支持 mp4 / mov / mkv / 音频文件</p>
        <ol className="empty-steps">
          <li>导入 Pocket 拍摄的口播原片</li>
          <li>调整目标间隔（默认 0.3 秒）</li>
          <li>逐切点试听衔接，全片紧凑预览</li>
          <li>导出成片进剪映二次创作</li>
        </ol>
      </div>
    </div>
  );
}
