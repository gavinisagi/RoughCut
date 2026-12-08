import { useEffect, useMemo, useState } from "react";
import { useStore } from "../store";
import { basename, fmtTime } from "../util";

import {projectSubtitles} from "@roughcut/core/pure";
import {project} from "../project";
import {renderTrack} from "../project-actions";

export function ExportDialog(){
  const {clips,name}=project();
  const plan=useStore(s=>s.plan), session=useStore(s=>s.session);
  const mediaState=useStore(s=>s.exportState);
  const [mode,setMode]=useState<"media"|"srt">("media");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState("");
  const [file,setFile]=useState((name||basename(plan?.input.path??"").replace(/\.[^.]+$/,"")||"成片")+".srt");
  const [approved,setApproved]=useState("");
  const captions=useMemo(()=>projectSubtitles(clips.length?clips.flatMap(c=>c.plan?[c.plan]:[]):plan?[plan]:[]),[clips,plan]);
  const missing=clips.some(c=>!c.plan);
  const track=clips.length>1 || (!!clips.length && !session?.media.audio);
  const locked=busy||mediaState.running;
  const close=()=>{if(!locked)useStore.getState().setExportState({open:false});};
  async function subtitleAction(write:boolean){
    setBusy(true);setError("");
    try{
      let path=approved;
      if(!path||!write){
        const suggested=/\.srt$/i.test(file)?file:file+".srt";
        path=await window.roughcut.selectSavePath(suggested)??"";
        if(!path)return;
        setFile(path);setApproved(path);
      }
      if(write){await window.roughcut.writeSubtitles(path,captions.text);setSaved(path);}
    }catch(e){setError("字幕保存失败，请检查保存位置后重试。"+String(e));}finally{setBusy(false);}
  }
  async function exportTrack(){
    setBusy(true);setError("");
    try{const path=await renderTrack(false);if(path){await window.roughcut.reveal(path);useStore.getState().setExportState({open:false});}}
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <div className="modal-backdrop" onClick={close}><div className="modal" role="dialog" aria-label="导出" onClick={e=>e.stopPropagation()}>
    <h3 className="card-title">导出</h3>
    {!saved&&!mediaState.done&&<div className="export-modes">{(["media","srt"] as const).map(value=><button key={value} disabled={locked}
      className={"btn"+(mode===value?" primary":"")} aria-pressed={mode===value} onClick={()=>{setMode(value);setError("");}}>{value==="srt"?"仅字幕":!track&&session&&!session.media.video?"音频":"成片"}</button>)}</div>}
    {mode==="srt"?(saved?<><p>字幕已导出</p><p className="mono">{saved}</p><div className="modal-actions"><button className="btn" onClick={()=>void window.roughcut.reveal(saved)}>打开所在文件夹</button><button className="btn primary" onClick={close}>完成</button></div></>:
    <><p>主轨道 · {captions.count} 条字幕</p><label className="field"><span>SubRip 字幕（.srt）</span><div className="path-row"><input aria-label="字幕文件名" value={file} disabled={busy} onChange={e=>{setApproved("");setFile(e.target.value);}}/><button className="btn" disabled={busy} onClick={()=>void subtitleAction(false)}>浏览</button></div></label>
    {(missing||!captions.count)&&<p>{missing?"请先定位或打开缺失的轨道片段":"当前主轨道没有可导出的字幕"}</p>}<div className="modal-actions"><button className="btn" disabled={busy} onClick={close}>取消</button><button className="btn primary" disabled={busy||missing||!captions.count||!file.trim()} onClick={()=>void subtitleAction(true)}>导出字幕</button></div></>):
    track?<div className="modal-actions"><button className="btn" disabled={busy} onClick={close}>取消</button><button className="btn primary" disabled={busy} onClick={()=>void exportTrack()}>开始导出</button></div>:<MediaExport/>}
    {error&&<p role="alert" className="banner error">{error}</p>}
  </div></div>;
}

function MediaExport() {
  const session = useStore((s) => s.session);
  const plan = useStore((s) => s.plan);
  const exportState = useStore((s) => s.exportState);
  const setExportState = useStore((s) => s.setExportState);
  const runExport = useStore((s) => s.runExport);

  const [output, setOutput] = useState("");
  const [crf, setCrf] = useState(18);
  const [preset, setPreset] = useState("veryfast");
  const [alsoAudio, setAlsoAudio] = useState(true);

  useEffect(() => {
    if (session && !output) {
      const base = session.media.path.replace(/\.[^.]+$/, "") + "_rough";
      setOutput(base + (session.media.video ? ".mp4" : ".wav"));
    }
  }, [session, output]);

  if (!session || !plan) return null;
  const { running, ratio, done, error } = exportState;
  // Audio-only sources have no video to encode: export an audio file instead.
  const audioOnly = !session.media.video;
  const ext = (output.match(/\.[^.]+$/)?.[0] ?? ".wav").toLowerCase();
  const setExt = (next: string) =>
    setOutput(output.replace(/\.[^.]+$/, "") + next);

  const pickPath = async () => {
    const p = await window.roughcut.selectSavePath(output);
    if (p) setOutput(p);
  };

  const close = () => {
    if (!running) setExportState({ open: false });
  };

  return (
    <>
        {!done && (
          <>
            <div className="export-summary mono">
              {fmtTime(plan.stats.originalDuration)} → {fmtTime(plan.stats.outputDuration)} ·{" "}
              {plan.stats.cutCount} 处切点
            </div>
            <label className="field">
              <span>输出文件</span>
              <div className="path-row">
                <input value={output} onChange={(e) => setOutput(e.target.value)} spellCheck={false} />
                <button className="btn small" onClick={() => void pickPath()} disabled={running}>
                  浏览
                </button>
              </div>
            </label>
            <div className="export-options">
              {audioOnly ? (
                <label className="field inline">
                  <span>音频格式</span>
                  <select value={ext} onChange={(e) => setExt(e.target.value)} disabled={running}>
                    <option value=".wav">WAV 无损音频</option>
                    <option value=".flac">FLAC 无损压缩</option>
                    <option value=".m4a">M4A 体积最小</option>
                  </select>
                </label>
              ) : (
                <>
                  <label className="field inline">
                    <span>画质 CRF</span>
                    <select value={crf} onChange={(e) => setCrf(Number(e.target.value))} disabled={running}>
                      <option value={16}>16 近无损（大文件）</option>
                      <option value={18}>18 推荐</option>
                      <option value={20}>20 均衡</option>
                      <option value={23}>23 较小体积</option>
                    </select>
                  </label>
                  <label className="field inline">
                    <span>编码速度</span>
                    <select value={preset} onChange={(e) => setPreset(e.target.value)} disabled={running}>
                      <option value="veryfast">veryfast 推荐</option>
                      <option value="fast">fast</option>
                      <option value="medium">medium 更小体积</option>
                    </select>
                  </label>
                  <label className="field inline checkbox">
                    <input
                      type="checkbox"
                      checked={alsoAudio}
                      onChange={(e) => setAlsoAudio(e.target.checked)}
                      disabled={running}
                    />
                    <span>同时导出纯音频 WAV</span>
                  </label>
                </>
              )}
            </div>

            {running && (
              <div className="progress">
                <div className="progress-bar" style={{ width: `${Math.round(ratio * 100)}%` }} />
                <span className="progress-text mono">{Math.round(ratio * 100)}%</span>
              </div>
            )}
            {error && <div className="banner error small">{error}</div>}

            <div className="modal-actions">
              <button className="btn" onClick={close} disabled={running}>
                取消
              </button>
              <button
                className="btn primary"
                disabled={running || !output.trim()}
                onClick={() => void runExport({ output: output.trim(), alsoAudio, crf, preset })}
              >
                {running ? "导出中 …" : "开始导出"}
              </button>
            </div>
          </>
        )}

        {done && (
          <>
            <div className="export-done">
              <p>✅ 导出完成</p>
              <ul>
                {done.output && <li className="mono">{basename(done.output)}</li>}
                {done.audioOutput && <li className="mono">{basename(done.audioOutput)}</li>}
                {done.reportPath && <li className="mono dim">{basename(done.reportPath)}（剪辑报告）</li>}
              </ul>
              <p className="dim">成片已导出，可打开文件查看。</p>
            </div>
            <div className="modal-actions">
              <button
                className="btn"
                onClick={() => {
                  const produced = done.output ?? done.audioOutput;
                  if (produced) void window.roughcut.reveal(produced);
                }}
              >
                打开所在文件夹
              </button>
              <button className="btn primary" onClick={() => setExportState({ open: false, done: null })}>
                完成
              </button>
            </div>
          </>
        )}
    </>
  );
}
