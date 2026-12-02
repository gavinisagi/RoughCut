import { roughStagePreview } from "@roughcut/core/pure";
import { CaptionEditor } from "./CaptionEditor";
import { useStore } from "../store";
import { fmtDuration, fmtTime } from "../util";
import { ReviewPanel } from "./ReviewPanel";

export function ParamsPanel() {
  const activeTab = useStore((s) => s.activeTab);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const plan = useStore((s) => s.plan);
  const recommendCount =
    plan?.transcript?.segments.filter((s) => s.verdict === "drop" && !s.dropped).length ?? 0;

  return (
    <aside className="params-pane">
      <div className="side-tabs">
        <button
          className={`side-tab ${activeTab === "params" ? "active" : ""}`}
          onClick={() => setActiveTab("params")}
        >
          静音修剪
        </button>
        <button
          className={`side-tab ${activeTab === "review" ? "active" : ""}`}
          onClick={() => setActiveTab("review")}
        >
          语义修剪
          {recommendCount > 0 && <span className="tab-badge">{recommendCount}</span>}
        </button>
        <button className={`side-tab ${activeTab === "captions" ? "active" : ""}`}
          onClick={() => setActiveTab("captions")}>字幕编辑</button>
      </div>
      {activeTab === "captions" ? <CaptionEditor key={plan?.input.path}/> : activeTab === "params" ? <ParamsTab /> : <ReviewPanel />}
    </aside>
  );
}

function ParamsTab() {
  const params = useStore((s) => s.params);
  const setParam = useStore((s) => s.setParam);
  const recompute = useStore((s) => s.recompute);
  const plan = useStore((s) => s.plan);

  const history=useStore(s=>s.history);
  const busy=useStore(s=>!!(s.loading||s.asrBusy));
  const summary=plan && roughStagePreview(plan);
  const original=plan?.confirmedStage?.original??plan?.input.path;
  // One-click = recompute, then play the tightened result from the top,
  // continuously (compact preview). Space stops it anytime.
  const oneClick = () => {
    recompute();
    useStore.getState().playCompact(0);
  };

  return (
    <>
      <div className="panel card">
        <h3 className="card-title">静音修剪</h3>
        <RoughFields params={params} setParam={setParam}/>
        <button className="btn primary wide" onClick={oneClick}>
          ⚡ 一键粗剪
        </button>
        {summary && <div>
          <p className="param-note">{original?.split("/").pop()} · {summary.count} 处静音 · 减去 {fmtTime(summary.removed)} · 确认后 {fmtTime(summary.duration)}</p>
          <button className="btn wide" disabled={busy || !history || !summary.count || !summary.duration}
            onClick={()=>void useStore.getState().switchRoughStage()}>确认粗剪</button>
          {!summary.duration && <p>请恢复部分切点，至少保留一段可播放内容。</p>}
          {!!history?.stages.length && <label>阶段历史 <select disabled={busy} value={history.head}
            onChange={e=>void useStore.getState().switchRoughStage(Number(e.target.value))}>
            {history.stages.map(stage=><option key={stage.id} value={stage.id}>{stage.id} · {stage.name}</option>)}
          </select></label>}
        </div>}
      </div>

      {plan && (
        <div className="panel card">
          <h3 className="card-title">剪辑统计</h3>
          <details><summary>管理静音切点</summary>
            {plan.cuts.filter(c=>c.kind==="pause").map(c=><div key={c.id}>
              <label><input type="checkbox" checked={c.enabled} onChange={()=>useStore.getState().toggleCut(c.id)}/> {fmtTime(c.remove[0])} – {fmtTime(c.remove[1])}</label>
              <button className="btn small" onClick={()=>useStore.getState().playCut(c.id)}>试听</button>
            </div>)}
          </details>
          <dl className="stats">
            <div>
              <dt>原始时长</dt>
              <dd className="mono">{fmtTime(plan.stats.originalDuration)}</dd>
            </div>
            <div>
              <dt>成片时长</dt>
              <dd className="mono accent-text">{fmtTime(plan.stats.outputDuration)}</dd>
            </div>
            <div>
              <dt>移除停顿</dt>
              <dd>
                {plan.stats.cutCount} 处
                {plan.stats.totalCuts !== plan.stats.cutCount
                  ? `（已禁用 ${plan.stats.totalCuts - plan.stats.cutCount}）`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>节省时间</dt>
              <dd className="saved">{fmtDuration(plan.stats.removedDuration)}</dd>
            </div>
          </dl>
        </div>
      )}
    </>
  );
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
        </div>
  </>;
}
