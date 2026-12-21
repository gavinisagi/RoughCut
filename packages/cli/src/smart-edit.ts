import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import createVad, {VADMode} from "@ozymandiasthegreat/vad";
import {
  adaptiveDraft, adoptionPlan, ANALYSIS_SAMPLE_RATE, analyzePcm, captionCandidates,
  captionFingerprint, codexExecutable, displayCues, emptyChanges, extractPcm, groupCaptionText,
  modelLayout, probeMedia, projectCues, proofreadAndReview, recommendPauses, reviewedPlan,
  roughStagePreview, sourceCues, subtitleDocument, uncutPlan, voiceFrames,
} from "@roughcut/core";
import {transcribeRough} from "./rough-transcript.js";

async function recommendedPlan(source:string) {
  const media=await probeMedia(source);
  const pcm=await extractPcm(source,ANALYSIS_SAMPLE_RATE);
  const audio=analyzePcm(pcm,ANALYSIS_SAMPLE_RATE);
  const flags=await voiceFrames(pcm,async rate=>new (await createVad())(VADMode.LOW_BITRATE,rate));
  const advice=recommendPauses(audio,flags);
  if(advice.reason!=="ready") throw new Error(advice.reason==="unavailable"
    ? "Local speech detector unavailable" : "Cannot distinguish speech from background noise");
  const base=adaptiveDraft(uncutPlan(media,advice.params),audio,advice,{});
  if(!base) throw new Error("Invalid recommended pause parameters");
  const {count,removed}=roughStagePreview(base);
  return {base:{...base,generator:"roughcut-cli/accept-all"},pauses:{
    params:advice.params,noiseFloorDb:advice.floor,uncertain:advice.uncertain,count,removedSec:removed,
  }};
}

// Only send surviving subtitle units for grouping. Never probe the model with a test prompt.
export async function smartEdit(source:string) {
  const executable=codexExecutable();
  if(!executable) throw new Error("--accept-all requires Codex CLI. Install it or set ROUGHCUT_CODEX.");
  const {base,pauses}=await recommendedPlan(source);
  const rough=await transcribeRough(source,base);
  const policy=await readFile(new URL("./semantic-edit-v1.md",import.meta.url),"utf8");
  const {signal}=new AbortController();
  const reply=await proofreadAndReview(source,rough,{},policy,executable,signal);
  const {after:plan,fixes,cuts,skipped}=adoptionPlan(reviewedPlan(rough,reply));
  const asset=randomUUID();
  const clips=[{id:randomUUID(),asset,plan}];
  const raw=sourceCues(clips,emptyChanges,true);
  const {input,owners}=captionCandidates(raw);
  let captionChanges=emptyChanges;
  if(input.units.length){
    const fingerprint=await captionFingerprint(raw,input,owners,"codex");
    const decision=await groupCaptionText(input,"codex",signal,executable);
    captionChanges={...emptyChanges,modelLayout:modelLayout(raw,decision,fingerprint)};
  }
  const srt=subtitleDocument(displayCues(projectCues(clips,captionChanges)));
  if(!srt.count) throw new Error("No timed subtitles remain after editing");
  const project={format:"roughcut-project-v1",assets:[{id:asset,media:base.input}],
    clips,selected:clips[0].id,backgrounds:[],captionChanges};
  return {plan,project,subtitles:srt.text,summary:{pauses,fixes,cuts,skipped,
    captionsBefore:raw.length,captionsAfter:srt.count,modelCalls:input.units.length?2:1}};
}
