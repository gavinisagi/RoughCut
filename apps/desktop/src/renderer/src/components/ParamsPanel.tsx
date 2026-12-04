import {project} from "../project";
import {useEffect,useState} from "react";
import {useRoughDraft,previewRough} from "../rough-draft";
import {withCutEnabled} from "@roughcut/core/pure";
import { roughStagePreview } from "@roughcut/core/pure";
import { CaptionEditor } from "./CaptionEditor";
import { useStore } from "../store";
import { fmtTime } from "../util";
import { ReviewPanel } from "./ReviewPanel";

export function ParamsPanel() {
  const tab = useStore((s) => s.activeTab);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const plan = useStore((s) => s.plan);
  const hasCaptions=project(p=>p.clips.some(c=>!!c.plan?.transcript))||!!plan?.transcript;
  const activeTab=tab==="captions"&&!hasCaptions?"review":tab;
  const recommendCount =
    plan?.transcript?.segments.filter((s) => s.verdict === "drop" && !s.dropped).length ?? 0;

  return (
    <aside className="params-pane">
      <div className="side-tabs">
        <button
          className={`side-tab ${activeTab === "params" ? "active" : ""}`}
          onClick={() => setActiveTab("params")}
        >
          粗剪
        </button>
        <button
          className={`side-tab ${activeTab === "review" ? "active" : ""}`}
          onClick={() => setActiveTab("review")}
        >
          AI 剪辑
          {recommendCount > 0 && <span className="tab-badge">{recommendCount}</span>}
        </button>
        {activeTab!=="params" && hasCaptions && <button className={`side-tab ${activeTab === "captions" ? "active" : ""}`}
          onClick={() => setActiveTab("captions")}>字幕</button>}
      </div>
      {activeTab === "captions" ? <CaptionEditor/> : activeTab === "params" ? <ParamsTab /> : <ReviewPanel />}
    </aside>
  );
}

function ParamsTab() {
  const params = useStore((s) => s.params);
  const setParam = useStore((s) => s.setParam);
  const recompute = useStore((s) => s.recompute);
  const base=useStore(s=>s.plan);
  const draft=useRoughDraft(base);
  const plan=draft??base;
  const [confirm,setConfirm]=useState(false);
  useEffect(()=>{setConfirm(false);if(base&&!draft&&!base.cuts.some(c=>c.kind==="pause")&&!base.confirmedStage)recompute();},[base,draft,recompute]);
  const history=useStore(s=>s.history);
  const busy=useStore(s=>!!(s.loading||s.asrBusy));
  const summary=plan && roughStagePreview(plan);
  const original=plan?.confirmedStage?.original??plan?.input.path;
  const range=plan?.sourceRange;
  const cuts=plan?.cuts.filter(c=>c.kind==="pause" && (!range||c.remove[1]>range[0]&&c.remove[0]<range[1]))??[];
  return <section className="panel card rough-inspector">
    <h3 title={original}>当前片段 · {original?.split("/").pop()}</h3>
    <RoughFields params={params} setParam={setParam}/>
    <div className="rough-summary">{cuts.length ? `已选 ${summary?.count??0} / ${cuts.length} 处 · 可缩短 ${summary?.removed.toFixed(2)} 秒` : "未发现可剪停顿，可调整检测参数"}</div>
    <details className="rough-debug"><summary>检测详情</summary><div className="rough-candidates">{cuts.map((c,index)=><div key={c.id}>
      <label><input type="checkbox" checked={c.enabled} onChange={()=>base&&plan&&previewRough(base,withCutEnabled(plan,c.id,!c.enabled))}/><span><strong>静音间隔 {index+1}</strong><small>{fmtTime(c.remove[0])} – {fmtTime(c.remove[1])}</small></span></label><span>{c.removedDuration.toFixed(2)} 秒</span>
      <button className="btn small" onClick={()=>useStore.getState().playCut(c.id,plan??undefined)}>试听</button>
    </div>)}</div></details>
    <div className="batch-actions"><button className="btn" disabled={busy} onClick={recompute}>分析停顿</button>
      {cuts.length>0 && <button className="btn primary" disabled={busy||JSON.stringify(params)!==JSON.stringify(plan?.params)||!history||!summary?.count||!summary.duration}
        onClick={()=>setConfirm(true)}>确认粗剪</button>}</div>
    {confirm&&<div role="dialog" aria-label="确认应用粗剪" className="rough-confirm"><strong>从主轨移除 {summary?.count} 处停顿？</strong><p>成片将缩短 {summary?.removed.toFixed(2)} 秒。</p><button className="btn" onClick={()=>setConfirm(false)}>取消</button> <button className="btn primary" onClick={()=>{setConfirm(false);void useStore.getState().switchRoughStage();}}>应用到主轨</button></div>}
  </section>;
}

function Slider(props: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="slider-field" title={props.hint}>
      <div className="slider-head">
        <span>{props.label}</span>
        <span className="mono slider-value">{props.fmt(props.value)}</span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function RoughFields({params,setParam}:{params:import("@roughcut/core/pure").AnalysisParams;setParam:(key:keyof import("@roughcut/core/pure").AnalysisParams,value:number)=>void}) {
  return <>
        <Slider
          label="目标间隔"
          hint="剪完后每处停顿的时长"
          value={params.targetGap}
          min={0.1}
          max={1.0}
          step={0.05}
          fmt={(v) => `${v.toFixed(2)} 秒`}
          onChange={(v) => setParam("targetGap", v)}
        />
        <details className="advanced-rough"><summary>高级参数</summary>
        <Slider
          label="最小停顿"
          hint="短于此的停顿不动（呼吸/字间隙）"
          value={params.minSilence}
          min={0.2}
          max={2.0}
          step={0.05}
          fmt={(v) => `${v.toFixed(2)} 秒`}
          onChange={(v) => setParam("minSilence", v)}
        />
        <Slider
          label="静音阈值"
          hint="低于此音量视为静音"
          value={params.thresholdDb}
          min={-60}
          max={-20}
          step={1}
          fmt={(v) => `${v.toFixed(0)} dB`}
          onChange={(v) => setParam("thresholdDb", v)}
        />
        <div className="pad-row">
          <label className="pad-field">
            <span>段尾保留 (ms)</span>
            <input
              type="number"
              min={0}
              max={500}
              step={10}
              value={Math.round(params.padAfter * 1000)}
              onChange={(e) => setParam("padAfter", Number(e.target.value) / 1000)}
              title="间隔中贴住上一句尾巴的最少留量，防止切掉字尾"
            />
          </label>
          <label className="pad-field">
            <span>段首保留 (ms)</span>
            <input
              type="number"
              min={0}
              max={500}
              step={10}
              value={Math.round(params.padBefore * 1000)}
              onChange={(e) => setParam("padBefore", Number(e.target.value) / 1000)}
              title="间隔中贴住下一句开头的最少留量，防止切掉字头"
            />
          </label>
        </div></details>
  </>;
}
