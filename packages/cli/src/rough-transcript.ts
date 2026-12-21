import {roughStageChild,roughStagePreview,timedWhisperRows,transcribeAudio,withTranscript,
  type CutPlan,type Transcript} from "@roughcut/core";

// Whisper and all later edits use the confirmed clock. Only the final export encodes media.
export async function transcribeRough(source:string,base:CutPlan){
  const rough=roughStagePreview(base).count ? roughStageChild(base,base.input) : base;
  const asr=await transcribeAudio(source,{phraseTiming:true,sourceKeep:rough.confirmedStage?.sourceKeep});
  const duration=rough.input.durationSec;
  const segments=(asr.alignedRows??timedWhisperRows(asr.segments,duration))
    .map(row=>row.end>duration?{...row,timingUnavailable:true as const}:row);
  const transcript:Transcript={engine:asr.engine,timingSource:"whisper",reviewedBy:null,segments};
  return withTranscript(rough,transcript);
}
