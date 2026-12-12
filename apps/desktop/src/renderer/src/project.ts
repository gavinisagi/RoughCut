import type {Chapter} from "@roughcut/core";
import {originalParts,type SpeedRange,validateSpeeds} from "@roughcut/core/pure";
import {checkLinks,projectRecordings,type RecordingLink} from "./recording-links";
import {anchorNotes,checkChanges,type CaptionChanges} from "./project-captions";
import {validateTrack,type Block} from "./background-track";
import {create} from "zustand";
import {assertPlan, normalizePlan, type CutPlan, type MediaInfo, type PresenterLayout} from "@roughcut/core/pure";

export type History = Awaited<ReturnType<Window["roughcut"]["stages"]>>;
export interface Asset {id:string; media:MediaInfo; missing?:boolean; hidden?:boolean}
export interface Clip {
  speeds?:SpeedRange[];
  captionOrigin?:string;
  id:string; asset:string; plan?:CutPlan; history?:History;
  layout?:{sourceCoordinates?:boolean;layout:PresenterLayout;keep:[number,number][]};
}
export interface ChapterRecord {fingerprint:string;chapters:Chapter[]}
export interface Project {chapterRecord?:ChapterRecord;recordingLinks?:RecordingLink[];captionChanges?:CaptionChanges;backgrounds:Block[];smoothSeams?:boolean;name?:string;assets:Asset[]; clips:Clip[]; selected:string|null}
export const project=create<Project>(()=>({chapterRecord:undefined,captionChanges:undefined,backgrounds:[],assets:[],clips:[],selected:null}));
export function updateClip(id:string,patch:Partial<Clip>) {
  project.setState(p=>{
    const prior=p.clips.find(c=>c.id===id);
    const clips=p.clips.map(c=>c===prior?{...c,...patch}:c);
    if(!p.recordingLinks?.length||!patch.plan||prior?.plan===patch.plan)return {clips};
    const previous=prior?.plan;
    if(previous&&JSON.stringify(originalParts(previous,previous.keepSegments,prior.speeds))===
      JSON.stringify(originalParts(patch.plan,patch.plan.keepSegments,prior.speeds)))return {clips};
    const backgrounds=projectRecordings(p.backgrounds,p.recordingLinks,clips);
    return JSON.stringify(backgrounds)===JSON.stringify(p.backgrounds)?{clips}:{clips,backgrounds};
  });
}
export function selectedClip() {
  const p=project.getState();
  return p.clips.find(c=>c.id===p.selected);
}
export function readProject(value:unknown):Project {
  const data=value as Project & {format?:string};
  if(data?.format!=="roughcut-project-v1") {
    const plan=normalizePlan(assertPlan(value));
    const asset=crypto.randomUUID(),id=crypto.randomUUID();
    return {backgrounds:[],smoothSeams:false,assets:[{id:asset,media:plan.confirmedStage?.originalMedia ?? plan.input}],clips:[{id,asset,plan}],selected:id};
  }
  if(!Array.isArray(data.assets)||!Array.isArray(data.clips)) throw Error("项目格式无效");
  const assets=new Map(data.assets.map(a=>[a.id,a]));
  if(assets.size!==data.assets.length || data.assets.some(a=>!a.id||typeof a.media?.path!=="string")) throw Error("素材列表无效");
  if(new Set(data.clips.map(c=>c.id)).size!==data.clips.length) throw Error("片段标识重复");
  const clips=data.clips.map(c=>{
    if(c.speeds)validateSpeeds(c.speeds);
    const a=assets.get(c.asset);
    if(!a||!c.id) throw Error("轨道引用的素材无效");
    const plan=c.plan && normalizePlan(assertPlan(c.plan));
    if(plan && (plan.confirmedStage?.original??plan.input.path)!==a.media.path) throw Error("片段与素材不匹配");
    return {...c,plan};
  });
  if(data.recordingLinks!==undefined)checkLinks(data.recordingLinks);
  if(data.backgrounds!==undefined) validateTrack(data.backgrounds);
  if(data.captionChanges!==undefined)checkChanges(data.captionChanges);
  const record = data.chapterRecord;
  const chapterRecord = record && /^[a-f0-9]{64}$/.test(record.fingerprint) &&
    Array.isArray(record.chapters) && record.chapters.every((chapter, i, chapters) =>
      chapter && Number.isFinite(chapter.start) && chapter.start >= 0 &&
      (i === 0 || chapter.start > chapters[i - 1].start) &&
      typeof chapter.title === "string" && chapter.title.trim() &&
      typeof chapter.summary === "string" && chapter.summary.trim()) ? record : undefined;
  return {chapterRecord,recordingLinks:data.recordingLinks,captionChanges:data.captionChanges && {...data.captionChanges,notes:anchorNotes(clips,data.captionChanges.notes)},backgrounds:data.backgrounds??[],smoothSeams:data.smoothSeams===true,assets:data.assets,clips,selected:clips.find(c=>c.id===data.selected)?.id??clips[0]?.id??null};
}
