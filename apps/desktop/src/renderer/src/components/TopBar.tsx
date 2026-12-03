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
        <span aria-hidden="true" className="brand-play"><svg width="20" height="22" viewBox="0 0 20 22" fill="currentColor"><path d="M2 2.4a1.5 1.5 0 0 1 2.3-1.2L18 9.6a1.7 1.7 0 0 1 0 2.8L6.8 19.2v-5l6-3.3L5.5 6.5v13L2 21z"/></svg></span> RoughCut <small>视频粗剪编辑器</small>
      </div>
      <div className="topbar-actions">
        <details ref={fileMenu} className="stage-menu file-menu"><summary className="project-name" title={name}>项目：{name||"未命名项目"}</summary><div onClick={()=>{if(fileMenu.current)fileMenu.current.open=false;}}>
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
        <button className="btn" onClick={() => perform(assets.length||!plan?saveProject():savePlan())} disabled={!!loading}>
          保存项目
        </button>
        <details ref={menu} className="stage-menu"><summary className="btn" aria-label="保存与阶段历史">▾</summary><div>
          <button className="btn" disabled={!!(multi||loading||asr||!plan?.transcript||!history)} onClick={()=>{menu.current!.open=false;void useStore.getState().saveCutStage("segment");}}>保存当前语义阶段</button>
          <label>阶段历史 <select disabled={!!(multi||loading||asr||!history?.stages.length)} value={history?.head??0} onChange={e=>void useStore.getState().switchRoughStage(Number(e.target.value))}>
            {!history?.stages.length&&<option value={0}>暂无阶段</option>}{history?.stages.map(s=><option key={s.id} value={s.id}>{s.id} · {s.name}</option>)}</select></label>
        </div></details>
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
