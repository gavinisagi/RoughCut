import {library,openSavedProject} from "./project-actions";
import {statusText,t} from "./interface-language";
import {batch} from "./batch-edit";
import {SpokenCard} from "./components/ParamsPanel";
import {ProjectTrack,ProjectLibrary} from "./components/ProjectTrack";
import {project} from "./project";
import {addAssets,perform} from "./project-actions";
import { useEffect,useState } from "react";
import { useStore } from "./store";
import { TopBar } from "./components/TopBar";

import { TrimWorkspace } from "./components/TrimWorkspace";

import { ExportDialog } from "./components/ExportDialog";
import { SettingsDialog } from "./components/SettingsDialog";

import {useInterfaceLanguage} from "./interface-language";

export function App() {
  useInterfaceLanguage(s=>s.language);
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
      if (document.querySelector(".presenter-editor,.bg-monitor-tools")) return;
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
          <span>{error && statusText(error)}</span>
          <button onClick={dismissError}>{t("关闭")}</button>
        </div>
      )}
      {loading && <div className="banner loading">{statusText(loading)}</div>}
      <div className="project-workspace">
        <ProjectLibrary onDragAssets={setDragAssets}/>
        {session ? <TrimWorkspace multi={multi}/> : multi ? <SpokenCard/> : hasAssets
          ? <div className="empty-state">{t("从素材库拖入片段，选择轨道片段开始剪辑")}</div>
          : <EmptyState/>}
      </div>

      <ProjectTrack dragAssets={dragAssets}/>
      {exportOpen && <ExportDialog />}
      {settingsOpen && <SettingsDialog />}
    </div>
  );
}

function EmptyState() {
  const {recent,busy}=library();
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
        <h1 className="empty-logo">{t("剪辑你的口播视频")}</h1>
        <p className="empty-sub">{t("看波形收紧停顿，让 AI 根据字幕找出重复表达。")}</p>
        <button className="btn primary big" onClick={() => perform(addAssets())} disabled={!!loading}>{t("导入口播素材")}</button>
        <button className="btn big" disabled={busy||!!loading} onClick={()=>perform(openSavedProject())}>{t("导入项目")}</button>
        <section className="recent-projects"><h3>{t("最近项目")}</h3>
        {!recent.length&&<p>{t("导入保存的 JSON 即可继续剪辑")}</p>}
        {recent.map(row=><div key={row.path}><button disabled={busy||!!loading} onClick={()=>perform(openSavedProject(row.path))}>
          <strong>{row.path.split(/[\\/]/).pop()}</strong><small>{row.path} · {new Date(row.time).toLocaleString(document.documentElement.lang)}</small></button>
          <button disabled={busy||!!loading} onClick={()=>perform(openSavedProject(undefined,row.path))}>{t("重新定位")}</button>
          <button disabled={busy} onClick={()=>perform(window.roughcut.forgetProject(row.path).then(recent=>library.setState({recent})))}>{t("移除记录")}</button></div>)}</section>
        <p className="empty-hint">{t("也可以把视频或音频拖到这里")}</p>
      </div>
    </div>
  );
}
