import {batch} from "../batch-edit";
import {useDismissDetails} from "./useDismissDetails";
import {project} from "../project";
import {addAssets,perform,renderTrack,restoreProject,saveProject} from "../project-actions";
import { useRef } from "react";
import { useStore } from "../store";


export function TopBar() {
  const session = useStore((s) => s.session);
  const plan = useStore((s) => s.plan);
  const savePlan = useStore((s) => s.savePlan);
  const setExportState = useStore((s) => s.setExportState);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const loading = useStore((s) => s.loading);

  const {assets,clips,name}=project();
  const picker = useRef<HTMLInputElement>(null);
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
        <details ref={fileMenu} className="stage-menu file-menu"><summary className="project-name" title={name} aria-label={`项目菜单，${name||"未命名项目"}`}>
          <span>{name||"未命名项目"}</span>
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </summary><div onClick={()=>{if(fileMenu.current)fileMenu.current.open=false;}}>
        <button className="btn" title="设置" onClick={() => setSettingsOpen(true)}>
          设置
        </button>
        <button className="btn" onClick={() => perform(addAssets())} disabled={!!loading}>
          导入素材
        </button>
        <input hidden ref={picker} type="file" accept=".json" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ""; if (file) perform(restoreProject(file));
        }}/>
        <button className="btn" disabled={!!loading} onClick={() => picker.current?.click()}>打开计划</button>
        </div></details>
        <div className="save-group"><button className="btn" onClick={() => perform(assets.length||!plan?saveProject():savePlan())} disabled={!!loading}>
          保存项目
        </button>
        <details ref={menu} className="stage-menu save-menu"><summary className="btn" aria-label="保存与阶段历史">▾</summary><div>
          <button className="btn" disabled={!!(multi||loading||asr||!plan?.transcript||!history)} onClick={()=>{menu.current!.open=false;void useStore.getState().saveCutStage("segment");}}>保存当前语义阶段</button>
          <section aria-label="阶段历史"><h3>阶段历史</h3>
            {!history?.stages.length&&<p>暂无已保存的阶段</p>}
            {history?.stages.slice().reverse().map(stage=><button type="button" className="history-item" key={stage.id}
              aria-current={history.head===stage.id?"step":undefined} data-stage={stage.id}
              disabled={!!(multi||loading||asr||history.head===stage.id)}
              onClick={()=>{menu.current!.open=false;void useStore.getState().switchRoughStage(stage.id);}}>
              <span>{stage.name}</span><small>{history.head===stage.id?"✓ 当前":`阶段 ${stage.id}`}</small>
            </button>)}</section>
        </div></details></div>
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
