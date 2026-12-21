import {execFileSync,spawnSync} from "node:child_process";
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {isAbsolute,join,resolve} from "node:path";
import {afterAll,beforeAll,describe,expect,it} from "vitest";
import {displayCues,projectCues,subtitleDocument} from "@roughcut/core";
import {readProject} from "../../../apps/desktop/src/renderer/src/project";
import {speechFixture} from "../../../scripts/adaptive-fixture.mjs";

const cli=resolve(__dirname,"../bin/roughcut.js");
describe.skipIf(process.platform==="win32")("agent smart edit",()=>{
  const dir=join(tmpdir(),"rc-smart-"+crypto.randomUUID());
  const whisper=join(dir,"whisper"),codex=join(dir,"codex"),log=join(dir,"calls");
  const source=join(dir,"口播 test.mkv");
  function run(file:string,mode="ok"){
    const env={...process.env,ROUGHCUT_WHISPER:whisper,ROUGHCUT_WHISPER_MODEL:whisper,
      ROUGHCUT_CODEX:mode==="missing"?join(dir,"absent"):codex,MODE:mode,CALLS:log};
    const result=spawnSync(process.execPath,[cli,"auto-edit",file,"--accept-all"],{cwd:dir,env,encoding:"utf8"});
    return {status:result.status,data:JSON.parse(result.stdout)};
  }
  beforeAll(()=>{
    mkdirSync(dir);
    // Preserve the synthetic samples exactly to compare the inferred pause clock.
    execFileSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","color=size=160x90:rate=25",
      "-f","s16le","-ar","16000","-ac","1","-i","-","-shortest","-c:v","libx264","-c:a","pcm_s16le",source],
      {input:speechFixture(-65)});
    writeFileSync(whisper,`#!/usr/bin/env node
const transcription=["重来","今夭","我们来试一下","再来一遍"].map((text,i)=>({
  offsets:{from:i*800,to:(i+1)*800},text
}));
require("fs").writeFileSync(process.argv[process.argv.indexOf("-of")+1]+".json",JSON.stringify({transcription}));`,{mode:0o700});
    writeFileSync(codex,`#!/usr/bin/env node
const fs=require("fs"),args=process.argv;
let prompt="";
process.stdin.on("data",chunk=>prompt+=chunk);
process.stdin.on("end",()=>{
 const schema=JSON.parse(fs.readFileSync(args[args.indexOf("--output-schema")+1]));
 const review=!!schema.properties.proof;
 fs.appendFileSync(process.env.CALLS,review?"review ":"group ");
 if(!review && (!prompt.includes("今天")||prompt.includes("再来一遍")))process.exit(2);
 const edits=["重来","今夭","我们来试一下","再来一遍"].map((anchor,i)=>({
   id:i+1,anchor,verdict:i===0?"drop":"review",reason:"synthetic"
 })).filter(row=>process.env.MODE==="all"||row.id===1||row.id===4);
 const reply=review?{proof:{last:4,boundaries:[],edits:[
  {id:2,original:"夭",replacement:"天",uncertain:true,reason:"synthetic"}]},review:{last:4,edits}}
  :{ends:process.env.MODE==="bad"?[9]:[2],marks:["2。"],glue:[]};
 fs.writeFileSync(args[args.indexOf("--output-last-message")+1],JSON.stringify(reply));
});`,{mode:0o700});
  });
  afterAll(()=>rmSync(dir,{recursive:true,force:true}));

  it("advertises explicit adoption, applies both verdicts and round trips final SRT through desktop",()=>{
    const catalog=JSON.parse(execFileSync(process.execPath,[cli,"capabilities"],{encoding:"utf8"}));
    const auto=catalog.commands.find((c:{name:string})=>c.name==="auto-edit");
    expect(auto.example).toEqual(["auto-edit","input.mp4"]);
    expect(auto.modes[0].example).toEqual(["auto-edit","input.mp4","--accept-all"]);
    const original=readFileSync(source);
    const {status,data}=run(source);
    expect(status,JSON.stringify(data)).toBe(0);
    expect(readFileSync(source).equals(original)).toBe(true);
    expect(readFileSync(log,"utf8")).toBe("review group ");
    expect(data).toMatchObject({ok:true,protocolVersion:1,reviewedBy:"codex",
      summary:{pauses:{count:2},fixes:1,cuts:2,skipped:0,captionsBefore:2,captionsAfter:1,modelCalls:2}});
    const {output,report,project,subtitles}=data.artifacts;
    for(const file of [output,report,project,subtitles]){
      expect(isAbsolute(file)&&existsSync(file)).toBe(true);
    }
    const plan=JSON.parse(readFileSync(report,"utf8"));
    expect(plan.params).toEqual(data.summary.pauses.params);
    const quiet=join(dir,"quiet.wav");
    execFileSync("ffmpeg",["-loglevel","error","-i",source,"-af","volume=-12dB",quiet]);
    const second=run(quiet);
    expect(second.status,JSON.stringify(second.data)).toBe(0);
    expect(second.data.artifacts.output).toBeNull();
    expect(existsSync(second.data.artifacts.audio)).toBe(true);
    expect(second.data.summary.pauses.params.thresholdDb).toBeLessThan(plan.params.thresholdDb);
    expect(plan.confirmedStage.sourceKeep).toHaveLength(3);
    expect(plan.transcript.segments.map((r:{dropped:boolean})=>r.dropped)).toEqual([true,false,false,true]);
    expect(data.durationSec).toBeCloseTo(plan.input.durationSec-1.6,0);
    const edit=readProject(JSON.parse(readFileSync(project,"utf8")));
    expect(edit.assets[0].media.path).toBe(source);
    const rendered=subtitleDocument(displayCues(projectCues(edit.clips,edit.captionChanges)));
    expect(rendered.text).toBe(readFileSync(subtitles,"utf8"));
    expect(rendered.text).toContain("00:00:00,000 --> 00:00:01,600\n今天我们来试一下。");
  },20000);

  it("rejects unreliable audio, missing Codex, whole removal and invalid grouping without artifacts",()=>{
    const silent=join(dir,"silent.wav");
    execFileSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","anullsrc","-t","2",silent]);
    const prior=readdirSync(dir).filter(name=>name.includes("-roughcut-"));
    for(const [file,mode,message] of [[silent,"ok","speech"],[source,"missing","ROUGHCUT_CODEX"],
      [source,"all","整个片段"],[source,"bad","caption"]]){
      const {status,data}=run(file,mode);
      expect(status).toBe(1);
      expect(data).toMatchObject({ok:false,error:{code:"COMMAND_FAILED",message:expect.stringContaining(message)}});
    }
    expect(readdirSync(dir).filter(name=>name.includes("-roughcut-"))).toEqual(prior);
  },20000);
});
