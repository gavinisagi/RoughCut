import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {analyzeAudio,extractThumbnails,probeMedia} from "@roughcut/core";

async function overview(path:string) {
  const media=await probeMedia(path);
  const audio=media.audio ? await analyzeAudio(path) : undefined;
  const frames:Uint8Array[]=[];
  let interval=1;
  if(media.video) {
    const dir=await mkdtemp(join(tmpdir(),"roughcut-filmstrip-"));
    try {
      const strip=await extractThumbnails(path,dir,{durationSec:media.durationSec,height:64,maxFrames:360});
      interval=strip.intervalSec;
      for(let i=1;i<=strip.count;i++) frames.push(await readFile(join(dir,"thumb_"+String(i).padStart(5,"0")+".jpg")));
    } finally {await rm(dir,{recursive:true,force:true});}
  }
  return {frames,interval,peaks:audio?.peaks,hop:audio?.hopSec??.01};
}

export type TrackOverview=Awaited<ReturnType<typeof overview>>;
let queue=Promise.resolve();
export function trackOverview(path:string) {
  const result=queue.then(()=>overview(path));
  queue=result.then(()=>{},()=>{});
  return result;
}
