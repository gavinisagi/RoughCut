import {transcribeRough} from "./rough-transcript.js";
import {smartEdit} from "./smart-edit.js";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {homedir} from "node:os";
import {dirname, join, parse, resolve} from "node:path";
import {
  analyzeFile, buildReport, codexExecutable, codexReview, createSpokenReviewer,
  exportCut, proofread, reviewTestSamples, testReviewSettings, withTranscript, type LlmConfig,
} from "@roughcut/core";

function configureTools() {
  if(process.platform==="darwin") {
    const roots=[join(homedir(),"Applications"),"/Applications"];
    const tools=roots.map(root=>join(root,"RoughCut.app","Contents","Resources","tools"))
      .find(dir=>existsSync(join(dir,"whisper-cli")) && existsSync(join(dir,"ggml-large-v3-turbo.bin")));
    if(tools) {
      process.env.ROUGHCUT_WHISPER ??= join(tools,"whisper-cli");
      process.env.ROUGHCUT_WHISPER_MODEL ??= join(tools,"ggml-large-v3-turbo.bin");
      process.env.ROUGHCUT_FFMPEG ??= tools;
    }
  }
}

async function pendingEdit(source:string,http:LlmConfig|null) {
  const {plan:base}=await analyzeFile(source);
  const executable=codexExecutable();
  let provider:LlmConfig|"codex"|null=null;
  if(executable || http || process.env.ROUGHCUT_CODEX) {
    try {
      await codexReview(reviewTestSamples,{executable});
      provider="codex";
    } catch(error) {
      // The desktop offers local transcription when no review provider is ready.
      if(http || process.env.ROUGHCUT_CODEX) throw error;
    }
    if(http) {
      const check=await testReviewSettings(http);
      if(!check.ok) throw new Error(check.message);
      provider=http;
    }
  }
  const rough=await transcribeRough(source,base);
  let transcript=rough.transcript!;
  const segments=transcript.segments;
  if(provider) {
    const {fixes,boundaries}=await proofread(segments,executable);
    transcript={...transcript,proofread:true,boundaries,segments:segments.map(row=>({...row,captionFixes:fixes[row.id]??[]}))};
    const policy=await readFile(new URL("./semantic-edit-v1.md",import.meta.url),"utf8");
    const verdicts=await createSpokenReviewer()(source,withTranscript(rough,transcript),
      transcript.segments.filter(row=>row.text),provider,{},policy,executable,()=>true,()=>{});
    const decisions=new Map(verdicts.map(v=>[v.id,v]));
    transcript={...transcript,reviewedBy:provider==="codex"?"codex":provider.model,
      segments:transcript.segments.map(row=>({...row,...decisions.get(row.id),dropped:row.dropped}))};
  }
  return withTranscript(rough,transcript);
}

export async function autoEdit(input:string,http:LlmConfig|null,acceptAll=false) {
  configureTools();
  const source=resolve(input);
  const smart=acceptAll ? await smartEdit(source) : undefined;
  const plan=smart?.plan ?? await pendingEdit(source,http);
  const video=!!plan.input.video;
  const directory=await mkdtemp(join(dirname(source),parse(source).name+"-roughcut-"));
  try {
    const output=join(directory,video?"final.mp4":"final.wav");
    const result=await exportCut(plan,{output});
    const report=join(directory,"report.json");
    await writeFile(report,JSON.stringify(buildReport(plan,result),null,2));
    const extras=smart ? {project:join(directory,"edit.roughcut.json"),subtitles:join(directory,"final.srt")} : undefined;
    if(smart && extras){
      await writeFile(extras.project,JSON.stringify(smart.project,null,2));
      await writeFile(extras.subtitles,smart.subtitles);
    }
    return {protocolVersion:1,ok:true,artifacts:{output:video?output:null,
      audio:video?null:output,report,...extras},durationSec:result.outputDurationSec,
      reviewedBy:plan.transcript?.reviewedBy,summary:smart?.summary};
  } catch(error) {
    await rm(directory,{recursive:true,force:true});
    throw error;
  }
}
