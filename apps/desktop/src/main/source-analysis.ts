import {statSync} from "node:fs";
import {analyzeAudio,probeMedia} from "@roughcut/core";

const entries=new Map<string,{key:string;media:ReturnType<typeof probeMedia>;audio?:ReturnType<typeof analyzeAudio>}>();
export function sourceKey(path:string){
  const stat=statSync(path);
  return JSON.stringify([path,stat.size,stat.mtimeMs]);
}
export function sourceData(path:string){
  const key=sourceKey(path);
  let entry=entries.get(path);
  if(!entry||entry.key!==key){
    const media=probeMedia(path);
    entry={key,media};entries.set(path,entry);
    media.catch(()=>{if(entries.get(path)?.media===media)entries.delete(path);});
  }
  return entry;
}
export function sourceAudio(path:string){
  const entry=sourceData(path);
  if(!entry.audio){
    const audio=analyzeAudio(path);entry.audio=audio;
    audio.catch(()=>{if(entry.audio===audio)entry.audio=undefined;});
  }
  return entry.audio;
}
export function releaseAnalysis(paths:Set<string>){
  for(const path of entries.keys())if(!paths.has(path))entries.delete(path);
}
