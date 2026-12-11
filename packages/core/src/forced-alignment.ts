import {spawn,type ChildProcessWithoutNullStreams} from "node:child_process";
import {createInterface} from "node:readline";
import {existsSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
export interface AlignmentWord {text:string;start:number;end:number}

// Reuse the weights across short windows, release them when the review goes idle.
export function alignmentRunner(script:string){
  const root=join(homedir(),"Library/Application Support/RoughCut/alignment");
  const python=process.env.ROUGHCUT_ALIGN_PYTHON??join(root,"venv/bin/python");
  const model=process.env.ROUGHCUT_ALIGN_MODEL??join(root,"model");
  let child:ChildProcessWithoutNullStreams|undefined,waiting:((words:AlignmentWord[])=>void)|undefined;
  let idle:ReturnType<typeof setTimeout>|undefined,queue=Promise.resolve();
  function stop(){clearTimeout(idle);const old=child;child=undefined;old?.kill();waiting?.([]);waiting=undefined;}
  process.once("exit",stop);
  function run(wav:string,text:string,duration:number):Promise<AlignmentWord[]>{
    if(!text.trim()||!existsSync(python)||!existsSync(join(model,"config.json")))return Promise.resolve([]);
    clearTimeout(idle);
    if(!child){
      const worker=spawn(python,["-u","-c",script,model],{env:{...process.env,HF_HUB_OFFLINE:"1",PYTORCH_ENABLE_MPS_FALLBACK:"1"}});
      child=worker;worker.stderr.resume();
      worker.on("error",()=>{if(child===worker)stop();});
      worker.stdin.on("error",()=>{if(child===worker)stop();});
      worker.on("exit",()=>{if(child===worker)stop();});
      createInterface({input:worker.stdout}).on("line",line=>{
        if(child!==worker)return;
        try{const data=JSON.parse(line);if(data.words||data.error)waiting?.(data.words??[]);}catch{}
      });
    }
    const worker=child;
    return new Promise(resolve=>{
      const timer=setTimeout(stop,90000);
      waiting=words=>{
        clearTimeout(timer);waiting=undefined;idle=setTimeout(stop,60000);idle.unref();
        resolve(Array.isArray(words)&&words.every((w,i)=>typeof w.text==="string"&&Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.start>=0&&w.end>=w.start&&w.end<=duration+.001&&(!i||w.start>=words[i-1].end))?words:[]);
      };
      worker.stdin.write(JSON.stringify({wav,text})+"\n");
    });
  }
  return (wav:string,text:string,duration:number)=>{
    const task=queue.then(()=>run(wav,text,duration));queue=task.then(()=>{},()=>{});return task;
  };
}
