import {restoreEdit} from "../timeline-history";
import {statusText,t} from "../interface-language";
import {batch} from "../batch-edit";
import {useDismissDetails} from "./useDismissDetails";
import {project} from "../project";
import {addAssets,perform,openSavedProject,closeProject,library,saveProject} from "../project-actions";
import { useEffect } from "react";
import { useStore } from "../store";


import {setInterfaceLanguage,useInterfaceLanguage} from "../interface-language";

export function TopBar() {
  const language=useInterfaceLanguage(s=>s.language);
  const session = useStore((s) => s.session);
  const plan = useStore((s) => s.plan);
  const savePlan = useStore((s) => s.savePlan);
  const setExportState = useStore((s) => s.setExportState);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const loading = useStore((s) => s.loading);

  const {assets,clips,name}=project();
  const projectBusy=library(s=>s.busy);
  useEffect(()=>{
    perform(window.roughcut.recentProjects().then(recent=>library.setState({recent})));
    const restore=(redo:boolean)=>{if(!useStore.getState().loading)perform(restoreEdit(redo));};
    const unsubscribe=window.roughcut.onTimelineHistory(restore);
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented || event.altKey || !(event.metaKey||event.ctrlKey) || event.key.toLowerCase()!=="z")return;
      if(event.target instanceof Element && event.target.closest("input,textarea,[contenteditable=true]"))return;
      event.preventDefault();restore(event.shiftKey);
    };
    window.addEventListener("keydown",key);
    return ()=>{unsubscribe();window.removeEventListener("keydown",key);};
  },[]);
  const menu=useDismissDetails();
  const fileMenu=useDismissDetails();
  const multi=batch(s=>s.selection);
  const history=useStore(s=>s.history);
  const asr=useStore(s=>s.asrBusy);
  const media = session?.media;
  return (
    <header className="topbar">
      <div className="logo">
        <img src="./scissors.svg" width="34" height="34" alt=""/> RoughCut
      </div>
      <div className="topbar-actions">
        <select className="btn interface-language" aria-label={language==="en"?"Interface language":"界面语言"} value={language}
          onChange={e=>setInterfaceLanguage(e.target.value==="en"?"en":"zh-CN")}>
          <option lang="zh-CN" value="zh-CN">简体中文</option>
          <option lang="en" value="en">English</option>
        </select>
        <details ref={fileMenu} className="stage-menu file-menu"><summary className="project-name" title={name} aria-label={(t("项目菜单，") + (name||t("未命名项目")))}>
          <span>{name||t("未命名项目")}</span>
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </summary><div onClick={()=>{if(fileMenu.current)fileMenu.current.open=false;}}>
        <button className="btn" title={t("设置")} onClick={() => setSettingsOpen(true)}>{t(" 设置 ")}</button>
        <button className="btn" onClick={() => perform(addAssets())} disabled={!!loading}>{t(" 导入素材 ")}</button>
        <button className="btn" disabled={!!loading||projectBusy} onClick={()=>perform(openSavedProject())}>{t("导入项目")}</button>
        <button className="btn" disabled={!!loading||projectBusy||!(assets.length||name||plan)} onClick={()=>perform(closeProject())}>{t("关闭项目")}</button>
        </div></details>
        <div className="save-group"><button className="btn" onClick={() => perform(assets.length||!plan?saveProject():savePlan())} disabled={!!loading}>{t(" 保存项目 ")}</button>
        <details ref={menu} className="stage-menu save-menu"><summary className="btn" aria-label={t("保存与阶段历史")}>▾</summary><div>
          <button className="btn" disabled={!!(multi||loading||asr||!plan?.transcript||!history)} onClick={()=>{menu.current!.open=false;void useStore.getState().saveCutStage("segment");}}>{t("保存当前语义阶段")}</button>
          <section aria-label={t("阶段历史")}><h3>{t("阶段历史")}</h3>
            {!history?.stages.length&&<p>{t("暂无已保存的阶段")}</p>}
            {history?.stages.slice().reverse().map(stage=><button type="button" className="history-item" key={stage.id}
              aria-current={history.head===stage.id?"step":undefined} data-stage={stage.id}
              disabled={!!(multi||loading||asr||history.head===stage.id)}
              onClick={()=>{menu.current!.open=false;void useStore.getState().switchRoughStage(stage.id);}}>
              <span>{statusText(stage.name)}</span><small>{history.head===stage.id?t("✓ 当前"):(t("阶段 ") + (stage.id))}</small>
            </button>)}</section>
        </div></details></div>
        <button
          className="btn primary"
          disabled={!!loading || (!plan && !clips.length) || (clips.length>0 && clips.every(c=>!c.plan?.keepSegments.length))}
          onClick={() => setExportState({ open: true, done: null, error: null, ratio: 0 })}
        >
          {clips.length<=1 && media && !media.video ? t("导出音频") : t("导出成片")}
        </button>
      </div>
    </header>
  );
}
