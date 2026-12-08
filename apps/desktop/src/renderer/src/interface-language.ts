import {create} from "zustand";
import {english} from "../../shared/english";

export type InterfaceLanguage = "zh-CN" | "en";
const storageKey = "roughcut.interfaceLanguage";
function initialLanguage(): InterfaceLanguage {
  try { return localStorage.getItem(storageKey) === "en" ? "en" : "zh-CN"; }
  catch { return "zh-CN"; }
}
export const useInterfaceLanguage = create<{language:InterfaceLanguage}>(() => ({language:initialLanguage()}));

function applyLanguage(language: InterfaceLanguage) {
  document.documentElement.lang = language;
  window.roughcut.setInterfaceLanguage(language);
}
export function setInterfaceLanguage(language: InterfaceLanguage) {
  try { localStorage.setItem(storageKey, language); } catch { /* Keep the session preference. */ }
  useInterfaceLanguage.setState({language});
  applyLanguage(language);
}
export function initializeInterfaceLanguage() {
  applyLanguage(useInterfaceLanguage.getState().language);
}
export function t(text: string): string {
  if (useInterfaceLanguage.getState().language !== "en") return text;
  const key = text.trim();
  if (!Object.hasOwn(english, key)) return text;
  return text.slice(0,text.length-text.trimStart().length) + english[key] + text.slice(text.trimEnd().length);
}

/** Format engine status messages at display time so running jobs follow the interface language. */
export function statusText(message:string):string {
  if (useInterfaceLanguage.getState().language !== "en") return message;
  if (Object.hasOwn(english,message.trim())) return t(message);
  const ipc = /^(.*?Error: )(.+)$/.exec(message);
  if (ipc) return ipc[1]+statusText(ipc[2]);
  const completed = /^已完成 (\d+) 段 · (\d+) 秒$/.exec(message);
  if (completed) return `Completed ${completed[1]} clips in ${completed[2]} s`;
  const pauses = /^(\d+) 处停顿 · 剪后 ([\d.]+) 秒$/.exec(message);
  if (pauses) return `${pauses[1]} pauses · output ${pauses[2]} s`;
  const candidates = /^(\d+) 条候选$/.exec(message);
  if (candidates) return candidates[1]+" candidates";
  const stage = /^阶段 (\d+)$/.exec(message);
  if (stage) return "Stage "+stage[1];
  const parts = message.split(" · ");
  if (parts.length>1) return parts.map(t).join(" · ");
  for (const prefix of ["正在准备 ", "无法读取素材：", "无法继续播放，请重新定位素材：", "请检查或重新定位素材 "]) {
    if (message.startsWith(prefix)) return t(prefix)+message.slice(prefix.length);
  }
  return message;
}

export function selectedClips(count:number, timeline=false):string {
  if (useInterfaceLanguage.getState().language==="en") {
    return (timeline ? "Timeline · " : "") + count + (count===1 ? " clip selected" : " clips selected");
  }
  return (timeline ? "主轨道 · 已选 " : "已选 ") + count + (timeline ? " 段" : " 个片段");
}
