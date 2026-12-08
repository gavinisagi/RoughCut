import {t} from "../interface-language";
import { useStore } from "../store";
import { fmtTime } from "../util";
import type { CutKind } from "@roughcut/core/pure";

export type Layers = Partial<Record<CutKind,boolean>>;
const labels = {pause:"静音修剪",segment:"语义修剪",manual:"手动剪辑"};

export function StageBar({expanded,saved,setLayer}: {
  expanded:Layers; saved:Layers; setLayer:(kind:CutKind,open:boolean)=>void
}) {
  const plan=useStore(s=>s.plan);
  const busy=useStore(s=>!!(s.loading || s.asrBusy || !s.history));
  const save=useStore(s=>s.saveCutStage);
  const apply=useStore(s=>s.setStageChoices);
  if (!plan) return null;
  return <section className="cut-layers" aria-label={t("修剪阶段")}>
    {(["pause","segment","manual"] as const).map(kind=>{
      const choices=kind==="segment" && plan.transcript
        ? plan.transcript.segments.filter(s=>!s.timingUnavailable && (s.dropped || s.restoredByUser || s.verdict==="drop" || s.verdict==="review"))
          .map(s=>({id:s.id,start:s.start,end:s.end,on:s.dropped}))
        : plan.cuts.filter(c=>c.kind===kind).map(c=>({id:c.id,start:c.remove[0],end:c.remove[1],on:c.enabled}));
      if(kind==="manual" && !choices.length) return null;
      const count=choices.filter(c=>c.on).length;
      return <div className="cut-layer" key={kind}>
        <div className="cut-layer-actions">
          <button className="btn small" aria-expanded={!!expanded[kind]} onClick={()=>setLayer(kind,!expanded[kind])}>
            {expanded[kind]?"▾":"▸"} {t(labels[kind])}{t(" · 已剪 ")}{count}/{choices.length}
          </button>
          {kind==="segment" && (!saved[kind] || expanded[kind]) && <button className="btn small"
            disabled={busy || (kind==="segment" && !plan.transcript)} onClick={async()=>{
              if(await save(kind)) setLayer(kind,false);
            }}>{t("保存语义阶段")}</button>}
          {expanded[kind] && <button className="btn small" disabled={busy || !count}
            onClick={()=>apply(kind,choices.map(c=>c.id),false)}>{t("全部不剪")}</button>}
        </div>
        {expanded[kind] && <div className="layer-choices" aria-label={t(labels[kind])+t("明细")}>
          {choices.length===0 && <span>{t("暂无切段")}</span>}
          {choices.map(c=><label key={c.id}><input type="checkbox" checked={c.on} disabled={busy}
            onChange={e=>apply(kind,[c.id],e.target.checked)}/>{fmtTime(c.start)}–{fmtTime(c.end)}</label>)}
        </div>}
      </div>;
    })}
  </section>;
}
