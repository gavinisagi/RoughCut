import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ParamsPanel } from "./ParamsPanel";
import { VideoPane } from "./VideoPane";

const key = "roughcut.trimPanelPercent";
const clamp = (n: number) => Math.min(60, Math.max(26, n));

export function TrimWorkspace() {
  const [percent, setPercent] = useState(() => {
    try { return clamp(Number(localStorage.getItem(key)) || 36); } catch { return 36; }
  });
  function resize(value: number) {
    const next = clamp(value);
    setPercent(next);
    try { localStorage.setItem(key, String(next)); } catch { /* Optional preference. */ }
  }
  const container = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  useEffect(() => {
    function move(e: PointerEvent) {
      if (dragging.current !== e.pointerId || !container.current) return;
      const bounds = container.current.getBoundingClientRect();
      resize((bounds.right - e.clientX) / bounds.width * 100);
    }
    const stop = () => { dragging.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
    };
  }, []);
  return <div ref={container} className="main-row trim-workspace" style={{ "--tool-width": percent + "%" } as CSSProperties}>
    <VideoPane />
    <div role="separator" aria-label="调整修剪面板宽度" aria-orientation="vertical" aria-valuemin={26}
      aria-valuemax={60} aria-valuenow={Math.round(percent)} tabIndex={0} className="trim-divider"
      title="拖动调整宽度，双击恢复默认"
      onDoubleClick={() => resize(36)}
      onPointerDown={e => { if (e.button === 0) dragging.current = e.pointerId; }}
      onKeyDown={e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault(); e.stopPropagation();
        resize(percent + (e.key === "ArrowLeft" ? 2 : -2));
      }}
    />
    <ParamsPanel />
  </div>;
}
