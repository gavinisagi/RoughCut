import {clipDuration,type SpeedRange} from "@roughcut/core/pure";
import {mkdtemp,writeFile,rm,rename} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve,dirname} from "node:path";
import {randomUUID} from "node:crypto";
import {exportCut,runFfmpeg,probeMedia,assertPlan,normalizePlan,type CutPlan,type ExportOptions} from "@roughcut/core";

export interface RenderClip {speeds?:SpeedRange[];seamCurves?:ExportOptions["seamCurves"]; plan:CutPlan; presenter?:ExportOptions["presenter"]; captionImages?:ExportOptions["captionImages"]}
export async function renderProject(input:RenderClip[],output:string,progress:(ratio:number)=>void, options:{crf?:number;preset?:string;audioOutput?:string}={}) {
  const {crf=18,preset="veryfast",audioOutput}=options;
  if(!Number.isInteger(crf)||crf<0||crf>51||!["veryfast","fast","medium"].includes(preset))throw Error("无效的编码设置");
  if(audioOutput&&resolve(audioOutput)===resolve(output))throw Error("请选择不同的音频输出路径");
  const clips=input.map(c=>({...c,plan:normalizePlan(assertPlan(c.plan))})).filter(c=>c.plan.keepSegments.length);
  if(!clips.length) throw Error("主轨道没有可输出的内容");
  if(clips.some(c=>[c.plan.confirmedStage?.original ?? c.plan.input.path,...(c.presenter?.clips??[]).map(b=>b.path)].some(p=>resolve(p)===resolve(output)||!!audioOutput&&resolve(p)===resolve(audioOutput)))) throw Error("请选择与素材不同的输出文件");
  const dir=await mkdtemp(join(tmpdir(),"roughcut-track-"));
  const pending=join(dirname(output),randomUUID()+".mp4");
  try {
    const video=clips.find(c=>c.plan.input.video)?.plan.input.video;
    const w=2*Math.ceil((video?.width??1280)/2),h=2*Math.ceil((video?.height??720)/2);
    const files=[];
    for(const [i,clip] of clips.entries()) {
      let {plan}=clip;
      const duration=clipDuration(clip);
      if(!plan.input.audio) {
        const path=join(dir,i+"-source.mkv");
        const original = plan.confirmedStage?.originalMedia ?? plan.input;
        await runFfmpeg(["-i",original.path,"-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-t",String(original.durationSec),path]);
        const media = await probeMedia(path);
        plan = plan.confirmedStage ? {...plan, confirmedStage:{...plan.confirmedStage,original:path,originalMedia:media}} : {...plan,input:media};
      }
      const raw=join(dir,i+(plan.input.video?"-cut.mp4":"-cut.wav"));
      await exportCut(plan,{...(plan.input.video?{output:raw}:{audioOutput:raw}),speeds:clip.speeds,seamCurves:clip.seamCurves,presenter:clip.presenter,captionImages:clip.captionImages,preset,crf});
      const name=i+".mp4";
      const sources=plan.input.video?["-i",raw]:["-f","lavfi","-i",`color=s=${w}x${h}:r=30`,"-i",raw];
      await runFfmpeg([...sources,"-map","0:v:0","-map",plan.input.video?"0:a:0":"1:a:0","-vf",`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`,"-t",String(duration),"-c:v","libx264","-preset",preset,"-crf",String(crf),"-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-ac","2",join(dir,name)]);
      files.push("file "+name+"\nduration "+duration);
      progress((i+1)/(clips.length+1));
    }
    const manifest=join(dir,"track.txt");
    await writeFile(manifest,files.join("\n"));
    await runFfmpeg(["-f","concat","-safe","1","-i",manifest,"-c","copy","-movflags","+faststart",pending]);
    if(audioOutput){
      const tempAudio=join(dirname(audioOutput),randomUUID()+".wav");
      try{await runFfmpeg(["-i",pending,"-vn","-c:a","pcm_s16le",tempAudio]);await rename(tempAudio,audioOutput);}
      finally{await rm(tempAudio,{force:true});}
    }
    await rename(pending,output);
    progress(1);
  } finally {await rm(pending,{force:true});await rm(dir,{recursive:true,force:true});}
}
