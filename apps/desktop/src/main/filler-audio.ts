import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import worker from "../../../../packages/core/src/align-worker.py?raw";
import {alignmentRunner,runFfmpeg,transcribeAudio,timedWhisperRows,type SpeedRange} from "@roughcut/core";

const align=alignmentRunner(worker);

export async function fillerAudio(path:string,parts:SpeedRange[],recognize=false){
  if(!parts.length||parts.length>100||parts.some(p=>![p.start,p.end,p.rate].every(Number.isFinite)||p.start<0||p.end<=p.start||p.rate<.25||p.rate>4)||
    parts.reduce((n,p)=>n+(p.end-p.start)/p.rate,0)>15)throw Error("Invalid audition window");
  const dir=await mkdtemp(join(tmpdir(),"roughcut-audition-"));
  try{
    const args:string[]=[],filters:string[]=[];
    parts.forEach((p,i)=>{
      args.push("-ss",String(p.start),"-t",String(p.end-p.start),"-i",path);
      filters.push(`[${i}:a]asetpts=PTS-STARTPTS,atempo=${Math.sqrt(p.rate)},atempo=${Math.sqrt(p.rate)}[a${i}]`);
    });
    filters.push(parts.map((_,i)=>`[a${i}]`).join("")+`concat=n=${parts.length}:v=0:a=1[out]`);
    const graph=join(dir,"audio.txt"),wav=join(dir,"sample.wav");
    await writeFile(graph,filters.join(";"));
    await runFfmpeg([...args,"-filter_complex_script",graph,"-map","[out]","-ac","1","-ar","16000",wav]);
    const segments=recognize?(await transcribeAudio(wav,{language:"zh"})).segments:[];
    const duration=parts.reduce((n,p)=>n+(p.end-p.start)/p.rate,0);
    const text=segments.map(s=>s.text).join("");
    const aligned=recognize&&text.trim()?await align(wav,text,duration):[];
    const words=aligned.length?aligned:timedWhisperRows(segments,duration+.001).flatMap(row=>row.words??[]);
    return {audio:recognize?"":(await readFile(wav)).toString("base64"),text,words,timingSource:aligned.length?"qwen":"whisper"};
  }finally{await rm(dir,{recursive:true,force:true});}
}
