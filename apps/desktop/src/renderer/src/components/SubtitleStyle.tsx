import {t} from "../interface-language";
import {useDismissDetails} from "./useDismissDetails";
import { useEffect, useState } from "react";

const fonts = { system: "系统无衬线", notosanssc: "Noto Sans SC", notoserifsc: "Noto Serif SC", mashanzheng: "马善政楷书" };
type Font = keyof typeof fonts;
type Style = { font: Font; scale: number; color: string; outline: boolean; plate: boolean };
const standard: Style = { font: "system", scale: 1, color: "#ffffff", outline: true, plate: false };
const presets: Record<string, Style> = {
  默认: standard,
  清晰口播: { ...standard, font: "notosanssc" },
  访谈: { ...standard, font: "notoserifsc", plate: true, outline: false },
  手写: { ...standard, font: "mashanzheng" },
};
const storageKey = "roughcut.subtitleStyle.v1";
const loads = new Map<string, Promise<void>>();

export function useSubtitleStyle() {
  const [style, setStyle] = useState<Style>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (s && Object.hasOwn(fonts, s.font) && [0.8, 1, 1.25].includes(s.scale) &&
          /^#[0-9a-f]{6}$/i.test(s.color) && typeof s.outline === "boolean" && typeof s.plate === "boolean") return s;
    } catch { /* Use defaults if local preferences cannot be read. */ }
    return standard;
  });
  const [loaded, setLoaded] = useState("");
  const [failed, setFailed] = useState("");
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(style)); } catch { /* Preview remains usable. */ }
  }, [style]);
  useEffect(() => {
    const id = style.font;
    if (id === "system") return;
    let active = true;
    setFailed("");
    let promise = loads.get(id);
    if (!promise) {
      promise = (async () => {
        const bytes = await window.roughcut.subtitleFont(id);
        const face = new FontFace("rc-" + id, bytes, { weight: id === "mashanzheng" ? "400" : "100 900" });
        document.fonts.add(await face.load());
      })();
      loads.set(id, promise);
    }
    promise.then(() => { if (active) setLoaded(id); }, () => {
      loads.delete(id);
      if (active) setFailed(id);
    });
    return () => { active = false; };
  }, [style.font]);
  const family = loaded === style.font ? "rc-" + loaded + ", sans-serif" : "sans-serif";
  const weight = style.font === "mashanzheng" ? 400 : style.font === "notoserifsc" ? 500 : 600;
  return { style, setStyle, family, weight, fallback: failed === style.font };
}

export function SubtitleStyleMenu({ settings }: { settings: ReturnType<typeof useSubtitleStyle> }) {
  const { style, setStyle, fallback } = settings;
  const preset = Object.keys(presets).find(k => Object.entries(presets[k]).every(([key,v]) => style[key as keyof Style] === v));
  const ref=useDismissDetails();
  return <details ref={ref} className="subtitle-menu"><summary className="btn small">{t("字幕样式")}</summary>
    <div className="subtitle-fields">
      <strong>{t("字幕样式")}</strong>
      <div className="subtitle-sample"><span style={{fontFamily:settings.family,fontWeight:settings.weight,fontSize:18*style.scale,color:style.color,textShadow:style.outline?"0 1px 3px #000, 1px 0 2px #000":undefined,background:style.plate?"#0009":undefined}}>{t("字幕预览")}</span></div>
      <label>{t("预设")}<select value={preset ?? ""} onChange={e => setStyle(presets[e.target.value])}>
        <option value="" disabled>{t("自定义")}</option>{Object.keys(presets).map(k => <option key={k} value={k}>{t(k)}</option>)}</select></label>
      <label>{t("字体")}<select value={style.font} onChange={e => setStyle({ ...style, font: e.target.value as Font })}>
        {Object.entries(fonts).map(([id,name]) => <option key={id} value={id}>{t(name)}</option>)}</select></label>
      <label>{t("字号")}<select value={style.scale} onChange={e => setStyle({ ...style, scale: Number(e.target.value) })}>
        <option value="0.8">{t("小")}</option><option value="1">{t("标准")}</option><option value="1.25">{t("大")}</option></select></label>
      <label>{t("字色")}<input type="color" value={style.color} onChange={e => setStyle({ ...style, color:e.target.value })}/></label>
      <label>{t("深色描边")}<input type="checkbox" checked={style.outline} onChange={e => setStyle({ ...style, outline:e.target.checked })}/></label>
      <label>{t("半透明底板")}<input type="checkbox" checked={style.plate} onChange={e => setStyle({ ...style, plate:e.target.checked })}/></label>
      {fallback && <span role="status">{t("字体不可用，已使用系统字体")}</span>}
      <button className="btn small" onClick={() => setStyle(standard)}>{t("恢复默认")}</button>
    </div>
  </details>;
}
