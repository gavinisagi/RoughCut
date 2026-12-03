export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const whole = Math.floor(s);
  const tenth = Math.floor((s - whole) * 10);
  return `${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenth}`;
}

export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec - m * 60);
  return m > 0 ? `${m}分${String(s).padStart(2, "0")}秒` : `${s}秒`;
}

export function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function clockLabel(time:number,full=false) {
  const sec=Math.max(0,Math.floor(time));
  const parts=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60];
  return (full||parts[0]?parts:parts.slice(1)).map(n=>String(n).padStart(2,"0")).join(":");
}
