import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {sourceAudio,sourceData} from "./source-analysis";
import {runFfmpeg,extractThumbnails} from "@roughcut/core";

async function buildOverview(path:string,level:"wave"|"coarse"|"detail") {
  const media=await sourceData(path).media;
  const audio=level==="wave" && media.audio ? await sourceAudio(path) : undefined;
  const frames:Uint8Array[]=[];
  let interval=1;
  if(media.video && level!=="wave") {
    const dir=await mkdtemp(join(tmpdir(),"roughcut-filmstrip-"));
    try {
      if(level==="coarse"){
        const count=Math.max(1,Math.min(6,Math.ceil(media.durationSec)));
        interval=media.durationSec/count;
        for(let i=0;i<count;i++){
          const file=join(dir,"sample.jpg");
          await runFfmpeg(["-v","error","-y","-ss",String(interval*i),"-i",path,"-frames:v","1","-vf","scale=-2:48",file]);
          frames.push(await readFile(file));
        }
      }else{
      const strip=await extractThumbnails(path,dir,{durationSec:media.durationSec,height:120,maxFrames:360});
      interval=strip.intervalSec;
      for(let i=1;i<=strip.count;i++) frames.push(await readFile(join(dir,"thumb_"+String(i).padStart(5,"0")+".jpg")));
      }
    } finally {await rm(dir,{recursive:true,force:true});}
  }
  return {frames,interval,peaks:audio?.peaks,hop:audio?.hopSec??.01};
}

export type TrackOverview=Awaited<ReturnType<typeof buildOverview>>;
type Level="wave"|"coarse"|"detail";
const cache=new WeakMap<ReturnType<typeof sourceData>,Partial<Record<Level,Promise<TrackOverview>>>>();
export function trackOverview(path:string,level:Level):Promise<TrackOverview>{
  const source=sourceData(path);
  const levels=cache.get(source)??{};
  cache.set(source,levels);
  const cached=levels[level];if(cached)return cached;
  const previous=level==="detail"?"coarse":level==="coarse"?"wave":null;
  const ready=previous?trackOverview(path,previous).catch(()=>undefined):Promise.resolve();
  const pending=ready.then(()=>buildOverview(path,level));
  levels[level]=pending;
  pending.catch(()=>{if(levels[level]===pending)delete levels[level];});
  return pending;
}
