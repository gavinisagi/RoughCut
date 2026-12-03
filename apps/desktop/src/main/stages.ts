import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertPlan, type CutPlan } from "@roughcut/core";

type Delta = { path: string[]; value?: unknown };
type CutGroup = "pause" | "segment";
interface Stage { cutGroup?: CutGroup; id: number; parent: number; name: string; changes: Delta[] }
interface History { version: 1; revision: number; head: number; stages: Stage[] }
const json = JSON.stringify;
function record(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null;
}

function diff(a: unknown, b: unknown, path: string[], out: Delta[]) {
  if (a === b) return;
  if (record(a) && record(b) && Array.isArray(a) === Array.isArray(b)
      && (!Array.isArray(a) || a.length === b.length)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], [...path,k], out);
  } else out.push({ path, value: b });
}

function replay(h: History, id: number): CutPlan {
  const chain: Stage[] = [];
  while (id) {
    const s = h.stages[id-1];
    if (!s || s.id !== id || s.parent >= id || s.parent < 0) throw new Error("阶段历史无效");
    chain.push(s); id = s.parent;
  }
  let root: unknown;
  for (const s of chain.reverse()) for (const change of s.changes) {
    const keys = change.path;
    if (!keys.length) { root = structuredClone(change.value); continue; }
    let obj = root as Record<string,unknown>;
    for (const key of keys) if (["__proto__","prototype","constructor"].includes(key)) throw new Error("阶段字段无效");
    for (const key of keys.slice(0,-1)) obj = obj[key] as Record<string,unknown>;
    const last = keys[keys.length-1];
    if (change.value === undefined) delete obj[last];
    else obj[last] = structuredClone(change.value);
  }
  return assertPlan(root);
}

export function editStages(dir: string, media: string, revision?: number, plan?: CutPlan, target?: number, name?: string, cutGroup?: CutGroup, child?: CutPlan, clipId?:string, inheritLegacy=false) {
  const stat = statSync(media);
  const key = createHash("sha256").update(json([media,stat.size,stat.mtimeMs])).digest("hex");
  const legacy = join(dir,key+".json");
  const file = clipId ? join(dir,createHash("sha256").update(json([key,clipId])).digest("hex")+".json") : legacy;
  if (clipId && inheritLegacy && !existsSync(file) && existsSync(legacy)) {
    writeFileSync(file,readFileSync(legacy),{flag:"wx",mode:0o600});
  }
  const h: History = existsSync(file) ? JSON.parse(readFileSync(file,"utf8")) : {version:1,head:0,revision:0,stages:[]};
  if (h.version !== 1) throw new Error("阶段文件版本不受支持");
  if (plan) {
    if (revision !== h.revision || (plan.confirmedStage?.original ?? plan.input.path) !== media) throw new Error("阶段历史已变化，请重新打开素材");
    if (target !== undefined && !h.stages.some(s => s.id === target)) throw new Error("找不到目标阶段");
    const changes: Delta[] = [];
    const base = h.head ? replay(h,h.head) : undefined;
    const clean = JSON.parse(json(assertPlan(plan)));
    if (base) clean.createdAt = base.createdAt;
    diff(base,clean,[],changes);
    if (changes.length || target === undefined) {
      const id = h.stages.length + 1;
      h.stages.push({id,cutGroup,parent:h.head,name:name?.trim().slice(0,60) || (target ? "回滚前的编辑" : "阶段 "+id),changes});
      h.head = id;
    }
    if (child) {
      const changes: Delta[] = [];
      diff(clean,child,[],changes);
      const id=h.stages.length+1;
      h.stages.push({id,parent:h.head,name:"已确认粗剪",cutGroup:"pause",changes});
      h.head=id;
    }
    if (target !== undefined) h.head = target;
    h.revision++;
    mkdirSync(dir,{recursive:true});
    const temp = file+"."+randomUUID()+".tmp";
    writeFileSync(temp,json(h),{mode:0o600}); renameSync(temp,file);
  }
  return { revision:h.revision,head:h.head,stages:h.stages.map(({id,parent,name,cutGroup})=>({id,parent,name,cutGroup})),plan:h.head ? replay(h,h.head) : null };
}
