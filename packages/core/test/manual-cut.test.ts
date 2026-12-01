import { expect,it } from "vitest";
import { addManualCut, assertPlan, buildPlan, normalizePlan, selectionStats, withCutEnabled, withTranscript } from "../src/plan.js";
import { renderCaptionSrt } from "../src/caption-srt.js";
import { defaultLayout, retimeLayout } from "../src/presenter.js";
import { DEFAULT_PARAMS } from "../src/types.js";

const plan = buildPlan({path:"example.wav",format:"wav",durationSec:20,sizeBytes:1,audio:null,video:null},
  {sampleRate:100,hopSec:.01,windowSec:.02,rmsDb:new Float32Array(2000),peaks:new Float32Array(),durationSec:20},DEFAULT_PARAMS);
it("unions manual and automatic cuts and keeps independent undo after reload",()=>{
  const pause = {id:1,kind:"pause" as const,enabled:true,pause:[13,13.5] as [number,number],
    remove:[13,13.5] as [number,number],removedDuration:.5};
  const base = normalizePlan({...plan,cuts:[pause]});
  const edited = addManualCut(base,12.4,14.1);
  expect(edited.stats.outputDuration).toBe(18.3);
  const loaded = normalizePlan(assertPlan(JSON.parse(JSON.stringify(edited))));
  expect(withCutEnabled(loaded,-1,false).keepSegments).toEqual(base.keepSegments);
  expect(selectionStats(loaded,13,13.5).reason).toBeTruthy();
  expect(selectionStats(loaded,0,20).reason).toBeTruthy();
  expect(assertPlan({...base,schemaVersion:4}).schemaVersion).toBe(6);
});
it("keeps the surviving words and moves caption, overlay and hold to output time",()=>{
  const base = withTranscript(plan,{engine:"test",reviewedBy:null,timingSource:"whisper",segments:[
    {id:1,start:1,end:3,text:"好好",dropped:false,words:[{text:"好",start:1,end:2},{text:"好",start:2,end:3}]},
    {id:2,start:4,end:5,text:"继续",dropped:false}]});
  const cut = addManualCut(base,2,3);
  expect(renderCaptionSrt(cut)).toContain("00:00:03,000 --> 00:00:04,000\n继续");
  expect(renderCaptionSrt(cut)).not.toContain("好好");
  const layout = defaultLayout();
  layout.clips = [{path:"demo.mp4",kind:"video",start:1,from:0,to:4,holds:[{at:1,extra:2}]}];
  expect(retimeLayout(layout,base.keepSegments,cut.keepSegments).clips.map(c=>[c.start,c.offset,c.visibleDuration]))
    .toEqual([[1,0,1],[2,2,4]]);
});
