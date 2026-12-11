import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runFfmpeg,transcribeAudio,type TranscribeOptions,type SpeedRange} from "@roughcut/core";

export async function transcribeTimeline(parts:(SpeedRange & {path:string;silent?:boolean})[],options:TranscribeOptions){
  if(!parts.length)throw Error("主轨没有可转录的声音");
  const dir=await mkdtemp(join(tmpdir(),"roughcut-timeline-asr-"));
  try{
    const files:string[]=[];
    let elapsed=0;
    for(let i=0;i<parts.length;i+=12){
      const args:string[]=[],filters:string[]=[],labels:string[]=[];
      let inputs=0;
      for(const [j,p] of parts.slice(i,i+12).entries()){
        if(!p.path||!Number.isFinite(p.start)||!Number.isFinite(p.end)||p.start<0||p.end<=p.start||![0.25,0.5,1,1.5,2,4].includes(p.rate))throw Error("无效的主轨音频范围");
        const startSample=Math.round(elapsed*16000);
        elapsed+=(p.end-p.start)/p.rate;
        const samples=Math.round(elapsed*16000)-startSample;
        if(!samples)continue;
        if(p.silent){
          filters.push(`anullsrc=r=16000:cl=mono,atrim=end_sample=${samples}[a${j}]`);
          labels.push(`[a${j}]`);
          continue;
        }
        const n=inputs++;
        args.push("-ss",String(p.start),"-t",String(p.end-p.start),"-i",p.path);
        const tempo=p.rate===1?"":",atempo="+Math.sqrt(p.rate)+",atempo="+Math.sqrt(p.rate);
        filters.push(`[${n}:a:0]aformat=sample_rates=16000:channel_layouts=mono${tempo},apad,atrim=end_sample=${samples},asetpts=N/SR/TB[a${j}]`);
        labels.push(`[a${j}]`);
      }
      if(!labels.length)continue;
      const file=files.length+".wav",graph=join(dir,"graph.txt");
      filters.push(labels.join("")+`concat=n=${labels.length}:v=0:a=1[out]`);
      await writeFile(graph,filters.join(";"));
      await runFfmpeg([...args,"-filter_complex_script",graph,"-map","[out]","-c:a","pcm_s16le",join(dir,file)]);
      files.push(file);
    }
    const list=join(dir,"list.txt"),wav=join(dir,"timeline.wav");
    await writeFile(list,files.map(f=>"file "+f).join("\n"));
    await runFfmpeg(["-f","concat","-i",list,"-c:a","copy",wav]);
    return await transcribeAudio(wav,options);
  }finally{await rm(dir,{recursive:true,force:true});}
}
