// Opt-in macOS evaluation. Only the frozen synthetic text goes to the model.
import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {analyzePcm,DEFAULT_PARAMS,extractPcm,semanticAnchors,uncutPlan} from "@roughcut/core";
import {corpus,manual} from "./semantic-corpus.mjs";

const {outputFiles}=await build({stdin:{contents:`
  export {assessEdits,semanticInput} from "./semantic-candidates";
  export {sentenceCandidates} from "./filler-cuts";
  export {autoSpokenCuts} from "./auto-spoken-cuts";
  export {projectCues} from "./project-captions";
`,resolveDir:join(process.cwd(),"apps/desktop/src/renderer/src")},bundle:true,format:"esm",platform:"node",write:false});
const {assessEdits,semanticInput,sentenceCandidates,autoSpokenCuts,projectCues}=
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));

const {rows,events}=corpus(),clips=[],waves=new Map(),samples=new Map();
const dir=mkdtempSync(join(tmpdir(),"roughcut-semantic-"));
const silence=seconds=>Buffer.alloc(Math.round(seconds*16000)*2);
try{
  for(const [i,event] of events.entries()){
    const segments=rows.filter(row=>row.group===i);
    const chunks=[silence(.5)];
    let time=.5;
    for(const row of segments){
      const original=row.words;
      const words=[];
      for(const [k,word] of original.entries()){
        if(!samples.has(word.text)){
          const path=join(dir,samples.size+".wav");
          for(let attempt=0;attempt<2;attempt++){
            try{
              execFileSync("say",["-v","Tingting","-o",path,"--data-format=LEI16@16000",word.text],
                {timeout:8000,killSignal:"SIGKILL"});
              break;
            }catch(error){
              if(attempt)throw error;
              rmSync(path,{force:true});
            }
          }
          const pcm=await extractPcm(path,16000);
          if(!pcm.some(n=>n))throw Error("Empty speech fixture");
          samples.set(word.text,pcm);
        }
        const pcm=samples.get(word.text);
        const length=Math.ceil(pcm.length/320)*.01+.1;
        chunks.push(silence(.05),pcm,Buffer.alloc(Math.round((length-.05)*32000)-pcm.length));
        words.push({text:word.text,start:time,end:time+length});
        const gap=k+1<original.length?original[k+1].start-word.end:.5;
        chunks.push(silence(gap));time+=length+gap;
      }
      Object.assign(row,{words,start:words[0].start,end:words.at(-1).end});
    }
    const audio=analyzePcm(Buffer.concat(chunks),16000);
    const id=String(i),path=id+".wav";
    waves.set(path,{hop:audio.hopSec,peaks:audio.peaks});
    const plan=uncutPlan({path,durationSec:audio.durationSec,format:"wav",sizeBytes:0,video:null,audio:null},DEFAULT_PARAMS);
    plan.transcript={engine:"synthetic",reviewedBy:null,timingSource:"whisper",segments};
    clips.push({id,asset:id,plan});
  }
}finally{rmSync(dir,{recursive:true,force:true});}
const project={clips,assets:[],backgrounds:[],selected:null};
const sentences=sentenceCandidates(project,clips.map(c=>c.id));
const edits=await semanticAnchors(semanticInput(project,sentences),"codex");
const checked=assessEdits(project,sentences,edits,waves);
const {next}=autoSpokenCuts(project,checked.filter(r=>r.safe).map(r=>r.cut));
const scores={repeat:[],gap:[],control:[]};
let unexpected=0;
for(const [i,e] of events.entries()){
  const {kind,id,first,last,after}=e;
  const clip=next.clips[i],cuts=clip.plan.cuts,words=rows[id].words;
  const expected=kind==="repeat"?[words[first-1].start,words[last-1].end]:
    kind==="gap"?[words[after-1].end+.15,words[after].start-.15]:null;
  const want=rows.filter(r=>r.group===i).flatMap(r=>r.words.filter((_,k)=>kind!=="repeat"||r.id!==id||k+1<first||k+1>last));
  const text=projectCues(next.clips,next.captionChanges).filter(c=>{
    const start=next.clips.slice(0,i).reduce((s,c)=>s+c.plan.stats.outputDuration,0);
    return c.start>=start-.001&&c.start<start+clip.plan.stats.outputDuration-.001;
  }).map(c=>c.text).join("");
  const touched=want.some(w=>cuts.some(c=>w.start<c.remove[1]-.001&&w.end>c.remove[0]+.001));
  if(touched)unexpected++;
  const correct=text===want.map(w=>w.text).join("")&&!touched&&(expected?
    cuts.length===1&&expected.every((t,k)=>Math.abs(t-cuts[0].remove[k])<.001):!cuts.length);
  const reason=checked.filter(r=>r.cut.clip===clip.id).map(r=>r.reason).join("/")||"模型未选";
  scores[kind].push(correct);
  console.log(kind,i+1,correct?"PASS":"MANUAL",correct?"":reason,touched?"unexpected deletion":"");
}
for(const [kind,results] of Object.entries(scores)){
  const solved=results.filter(Boolean).length;
  console.log(kind,solved+"/"+results.length,"needs manual",results.length-solved);
  if(solved<results.length*(kind==="control"?1:.9))process.exitCode=1;
}
console.log("unexpected protected word removals",unexpected,"manual-only",manual.length,"manual edits performed",0);
if(unexpected)process.exitCode=1;
