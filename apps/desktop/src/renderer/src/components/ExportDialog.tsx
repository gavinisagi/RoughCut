import {clipDuration,clipEnd} from "@roughcut/core/pure";
import {statusText,t} from "../interface-language";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "../store";
import { basename, fmtTime } from "../util";

import {displayCues,projectCues} from "../project-captions";
import {projectSubtitles,subtitleDocument} from "@roughcut/core/pure";
import {project} from "../project";
import {renderTrack} from "../project-actions";

export function ExportDialog(){
  const {clips,name,captionChanges}=project();
  const plan=useStore(s=>s.plan), session=useStore(s=>s.session);
  const mediaState=useStore(s=>s.exportState);
  const [mode,setMode]=useState<"media"|"srt">("media");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState("");
  const [file,setFile]=useState((name||basename(plan?.input.path??"").replace(/\.[^.]+$/,"")||t("成片"))+".srt");
  const [approved,setApproved]=useState("");
  const captions=useMemo(()=>clips.length?subtitleDocument(displayCues(projectCues(clips,captionChanges))):projectSubtitles(clips.length?clips.flatMap(c=>c.plan?[c.plan]:[]):plan?[plan]:[]),[clips,plan,captionChanges]);
  const missing=clips.some(c=>!c.plan);
  const backgrounds=project(p=>p.backgrounds);
  const track=backgrounds.some(b=>!b.disabled&&clipEnd(b)>clips.reduce((n,c)=>n+clipDuration(c),0)) || clips.length>1 || (!!clips.length && !session?.media.audio);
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
    }catch(e){setError(t("字幕保存失败，请检查保存位置后重试。")+String(e));}finally{setBusy(false);}
  }
  return <div className="modal-backdrop" onClick={close}><div className="modal" role="dialog" aria-label={t("导出")} onClick={e=>e.stopPropagation()}>
    <h3 className="card-title">{t("导出")}</h3>
    {!saved&&!mediaState.done&&<div className="export-modes">{(["media","srt"] as const).map(value=><button key={value} disabled={locked}
      className={"btn"+(mode===value?" primary":"")} aria-pressed={mode===value} onClick={()=>{setMode(value);setError("");}}>{value==="srt"?t("仅字幕"):!track&&session&&!session.media.video?t("音频"):t("成片")}</button>)}</div>}
    {mode==="srt"?(saved?<><p>{t("字幕已导出")}</p><p className="mono">{saved}</p><div className="modal-actions"><button className="btn" onClick={()=>void window.roughcut.reveal(saved)}>{t("打开所在文件夹")}</button><button className="btn primary" onClick={close}>{t("完成")}</button></div></>:
    <><p>{t("主轨道 · ")}{captions.count}{t(" 条字幕")}</p><label className="field"><span>{t("SubRip 字幕（.srt）")}</span><div className="path-row"><input aria-label={t("字幕文件名")} value={file} disabled={busy} onChange={e=>{setApproved("");setFile(e.target.value);}}/><button className="btn" disabled={busy} onClick={()=>void subtitleAction(false)}>{t("浏览")}</button></div></label>
    {(missing||!captions.count)&&<p>{missing?t("请先定位或打开缺失的轨道片段"):t("当前主轨道没有可导出的字幕")}</p>}<div className="modal-actions"><button className="btn" disabled={busy} onClick={close}>{t("取消")}</button><button className="btn primary" disabled={busy||missing||!captions.count||!file.trim()} onClick={()=>void subtitleAction(true)}>{t("导出字幕")}</button></div></>):
    <MediaExport track={track}/>}
    {error&&<p role="alert" className="banner error">{error && statusText(error)}</p>}
  </div></div>;
}

function MediaExport({track}:{track:boolean}) {
  const {clips}=project();
  const plan = useStore((s) => s.plan);
  const exportState = useStore((s) => s.exportState);
  const setExportState = useStore((s) => s.setExportState);
  const runExport = useStore((s) => s.runExport);

  const [output, setOutput] = useState("");
  const [crf, setCrf] = useState(18);
  const [preset, setPreset] = useState("veryfast");
  const [alsoAudio, setAlsoAudio] = useState(!track);
  const first=track?clips.find(c=>c.plan)?.plan:plan;

  useEffect(() => {
    if (first && !output) {
      const base = first.input.path.replace(/\.[^.]+$/, "") + "_rough";
      setOutput(base + (track||first.input.video ? ".mp4" : ".wav"));
    }
  }, [first,track,output]);

  if(!first)return null;
  const { running, ratio, done, error } = exportState;
  // Audio-only sources have no video to encode: export an audio file instead.
  const audioOnly = !track && !first.input.video;
  const stats=track?clips.reduce((sum,c)=>({originalDuration:sum.originalDuration+(c.plan?.sourceRange?c.plan.sourceRange[1]-c.plan.sourceRange[0]:c.plan?.stats.originalDuration??0),
    outputDuration:sum.outputDuration+clipDuration(c),cutCount:sum.cutCount+(c.plan?.stats.cutCount??0)}),
    {originalDuration:0,outputDuration:0,cutCount:0}):{...first.stats,outputDuration:clips.length?clipDuration(clips[0]):first.stats.outputDuration};
  if(track)stats.outputDuration=Math.max(stats.outputDuration,...project.getState().backgrounds.filter(b=>!b.disabled).map(clipEnd));
  async function submit(){
    if(!track)return runExport({output:output.trim(),alsoAudio,crf,preset});
    setExportState({running:true,ratio:0,done:null,error:null});
    const dest=output.trim(),audioOutput=alsoAudio?dest.replace(/\.mp4$/i,"")+".wav":undefined;
    try{
      await renderTrack(false,{output:dest,crf,preset,audioOutput});
      setExportState({running:false,ratio:1,done:{output:dest,audioOutput:audioOutput??null,reportPath:null}});
    }catch(error){setExportState({running:false,error:String(error)});}
  }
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
              {fmtTime(stats.originalDuration)} → {fmtTime(stats.outputDuration)} ·{" "}
              {stats.cutCount}{t(" 处切点 ")}</div>
            <label className="field">
              <span>{t("输出文件")}</span>
              <div className="path-row">
                <input value={output} onChange={(e) => setOutput(e.target.value)} spellCheck={false} />
                <button className="btn small" onClick={() => void pickPath()} disabled={running}>{t(" 浏览 ")}</button>
              </div>
            </label>
            <div className="export-options">
              {audioOnly ? (
                <label className="field inline">
                  <span>{t("音频格式")}</span>
                  <select value={ext} onChange={(e) => setExt(e.target.value)} disabled={running}>
                    <option value=".wav">{t("WAV 无损音频")}</option>
                    <option value=".flac">{t("FLAC 无损压缩")}</option>
                    <option value=".m4a">{t("M4A 体积最小")}</option>
                  </select>
                </label>
              ) : (
                <>
                  <label className="field inline">
                    <span>{t("画质 CRF")}</span>
                    <select value={crf} onChange={(e) => setCrf(Number(e.target.value))} disabled={running}>
                      <option value={16}>{t("16 近无损（大文件）")}</option>
                      <option value={18}>{t("18 推荐")}</option>
                      <option value={20}>{t("20 均衡")}</option>
                      <option value={23}>{t("23 较小体积")}</option>
                    </select>
                  </label>
                  <label className="field inline">
                    <span>{t("编码速度")}</span>
                    <select value={preset} onChange={(e) => setPreset(e.target.value)} disabled={running}>
                      <option value="veryfast">{t("veryfast 推荐")}</option>
                      <option value="fast">fast</option>
                      <option value="medium">{t("medium 更小体积")}</option>
                    </select>
                  </label>
                  <label className="field inline checkbox">
                    <input
                      type="checkbox"
                      checked={alsoAudio}
                      onChange={(e) => setAlsoAudio(e.target.checked)}
                      disabled={running}
                    />
                    <span>{t("同时导出纯音频 WAV")}</span>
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
            {error && <div className="banner error small">{error && statusText(error)}</div>}

            <div className="modal-actions">
              <button className="btn" onClick={close} disabled={running}>{t(" 取消 ")}</button>
              <button
                className="btn primary"
                disabled={running || !output.trim()}
                onClick={() => void submit()}
              >
                {running ? t("导出中 …") : t("开始导出")}
              </button>
            </div>
          </>
        )}

        {done && (
          <>
            <div className="export-done">
              <p>{t("✅ 导出完成")}</p>
              <ul>
                {done.output && <li className="mono">{basename(done.output)}</li>}
                {done.audioOutput && <li className="mono">{basename(done.audioOutput)}</li>}
                {done.reportPath && <li className="mono dim">{basename(done.reportPath)}{t("（剪辑报告）")}</li>}
              </ul>
              <p className="dim">{t("成片已导出，可打开文件查看。")}</p>
            </div>
            <div className="modal-actions">
              <button
                className="btn"
                onClick={() => {
                  const produced = done.output ?? done.audioOutput;
                  if (produced) void window.roughcut.reveal(produced);
                }}
              >{t(" 打开所在文件夹 ")}</button>
              <button className="btn primary" onClick={() => setExportState({ open: false, done: null })}>{t(" 完成 ")}</button>
            </div>
          </>
        )}
    </>
  );
}
