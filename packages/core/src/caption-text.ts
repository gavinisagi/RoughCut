import type { SpeechSegment } from "./types.js";

// Each display part belongs to its original ASR token, or to the whole cue
// when word timings are unavailable. Edits never rewrite recognition data.
function sourceParts(row: SpeechSegment): string[] {
  const parts = row.words?.map(w => w.text);
  if (!parts?.length || parts.join("").trim() !== row.text?.trim()) return [row.text ?? ""];
  parts[0] = parts[0].trimStart();
  parts[parts.length-1] = parts[parts.length-1].trimEnd();
  return parts;
}

function originalParts(row: SpeechSegment): string[] {
  let parts = sourceParts(row);
  for (const fix of [...(row.captionFixes ?? [])].reverse()) {
    if (fix.accepted && parts.join("").slice(fix.start,fix.start+fix.original.length) === fix.original)
      parts = spliceParts(parts,fix.start,fix.start+fix.original.length,fix.replacement);
  }
  return parts;
}

export function captionText(row: SpeechSegment, range?: readonly [number,number]): string {
  const parts = row.captionParts ?? originalParts(row);
  if (!range || parts.length !== row.words?.length) return parts.join("");
  return parts.filter((_,i) => row.words![i].end > range[0] && row.words![i].start < range[1]).join("");
}

function spliceParts(parts: string[], start: number, end: number, replacement: string) {
  let offset = 0;
  let inserted = false;
  return parts.map((part,i) => {
    const left = offset;
    offset += part.length;
    if (offset <= start && i !== parts.length-1 || left > end) return part;
    const prefix = part.slice(0, Math.max(0,start-left));
    const suffix = part.slice(Math.max(0,end-left));
    const middle = inserted ? "" : replacement;
    inserted = true;
    return prefix + middle + suffix;
  });
}

function withParts(row: SpeechSegment, parts: string[]): SpeechSegment {
  if (parts.join("") === originalParts(row).join("")) {
    const {captionParts: _old, ...original} = row;
    return original;
  }
  return {...row,captionParts:parts};
}

export function editCaption(row: SpeechSegment, next: string): SpeechSegment {
  const before = captionText(row);
  if (before === next) return row;
  let prefix = 0, suffix = 0;
  while (prefix < before.length && prefix < next.length && before[prefix] === next[prefix]) prefix++;
  while (suffix < before.length-prefix && suffix < next.length-prefix &&
    before[before.length-1-suffix] === next[next.length-1-suffix]) suffix++;
  return withParts(row,spliceParts(row.captionParts ?? originalParts(row),prefix,before.length-suffix,
    next.slice(prefix,next.length-suffix)));
}

export function replaceCaption(row: SpeechSegment, find: string, replacement: string): SpeechSegment {
  if (!find || find === replacement) return row;
  const text = captionText(row);
  const hits: number[] = [];
  for (let at = text.indexOf(find); at >= 0; at = text.indexOf(find,at+find.length)) hits.push(at);
  if (!hits.length) return row;
  let parts = row.captionParts ?? originalParts(row);
  for (const at of hits.reverse()) parts = spliceParts(parts,at,at+find.length,replacement);
  return withParts(row,parts);
}
