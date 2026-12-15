import {statSync} from "node:fs";
import {ANALYSIS_SAMPLE_RATE,recommendPauses,type PauseAdvice,analyzePcm,extractPcm,probeMedia} from "@roughcut/core";
import {voiceFrames} from "./local-vad";

async function analyzeSource(path:string) {
  const pcm=await extractPcm(path,ANALYSIS_SAMPLE_RATE);
  if(!pcm.length) throw Error("No audio data decoded. Does the input have an audio track?");
  return {...analyzePcm(pcm,ANALYSIS_SAMPLE_RATE),voice:await voiceFrames(pcm)};
}

const entries=new Map<string,{key:string;media:ReturnType<typeof probeMedia>;audio?:ReturnType<typeof analyzeSource>}>();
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
    const audio=analyzeSource(path);entry.audio=audio;
    audio.catch(()=>{if(entry.audio===audio)entry.audio=undefined;});
  }
  return entry.audio;
}
export function releaseAnalysis(paths:Set<string>){
  for(const path of entries.keys())if(!paths.has(path))entries.delete(path);
}

// Cache only within a decoded source version. Bound split-range entries per source.
const adviceCache=new WeakMap<Awaited<ReturnType<typeof analyzeSource>>,Map<string,PauseAdvice>>();
export async function sourceAdvice(path:string,range?:[number,number]):Promise<PauseAdvice>{
  const entry=sourceData(path);
  if(!(await entry.media).audio)return {reason:"unavailable"};
  const audio=await sourceAudio(path);
  if(entry.key!==sourceKey(path))throw Error("素材发生变化，请重新定位");
  const key=JSON.stringify(["vad1",range]);
  const cache=adviceCache.get(audio)??new Map<string,PauseAdvice>();
  const result=cache.get(key)??recommendPauses(audio,audio.voice,range);
  if(cache.size>=16&&!cache.has(key))cache.clear();
  cache.set(key,result);
  adviceCache.set(audio,cache);
  return result;
}
