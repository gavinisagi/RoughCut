import { expect,it } from "vitest";
import { mapStageRanges, roughStageChild, roughStagePreview, splitInstance,addManualCut, assertPlan, buildPlan, normalizePlan, selectionStats, withCutEnabled, withTranscript } from "../src/plan.js";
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
  expect(assertPlan({...base,schemaVersion:4}).schemaVersion).toBe(8);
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

it("allows a track instance to be cut empty and restored without editing its source plan",()=>{
  const edited=addManualCut(plan,0,20,true);
  expect(edited.keepSegments).toEqual([]);
  expect(edited.stats.outputDuration).toBe(0);
  expect(withCutEnabled(edited,-1,false).keepSegments).toEqual(plan.keepSegments);
  expect(selectionStats(plan,0,20).reason).toBeTruthy();
});

it("splits edited output time into persistent non-overlapping source intervals",()=>{
  const edited=addManualCut(plan,2,5);
  const [left,right]=splitInstance(edited,4);
  expect(left.keepSegments).toEqual([[0,2],[5,7]]);
  expect(right.keepSegments).toEqual([[7,20]]);
  expect(withCutEnabled(right,-1,false).keepSegments).toEqual([[7,20]]);
  expect(normalizePlan(assertPlan(JSON.parse(JSON.stringify(left)))).keepSegments).toEqual(left.keepSegments);
});

it("confirms only silence, then maps a later edit across the original seam",()=>{
  const input={...plan.input,durationSec:10};
  const cut={id:1,kind:"pause" as const,enabled:true,pause:[3,5] as [number,number],
    remove:[3,5] as [number,number],removedDuration:2};
  const parent=normalizePlan({...plan,input,cuts:[cut]});
  const child=roughStageChild(parent,{...input,path:"stage.wav",durationSec:8});
  expect(child.stats.outputDuration).toBe(8);
  expect(roughStagePreview(child).count).toBe(0);
  expect(mapStageRanges(child.confirmedStage!.sourceKeep,[[3,4],[4,5]])).toEqual([[5,6],[6,7]]);
  expect(mapStageRanges(child.confirmedStage!.sourceKeep,addManualCut(child,4,5).keepSegments))
    .toEqual([[0,3],[5,6],[7,10]]);
  expect(parent.input.durationSec).toBe(10);
});

it("preserves fractional split times across confirmed-stage source gaps",()=>{
  const start=1.00013,end=6.64849;
  const mapped=mapStageRanges([[0,3],[7,12]],[[start,end]]);
  expect(mapped).toHaveLength(2);
  expect(mapped[0][0]).toBe(start);
  expect(mapped[1][1]).toBeCloseTo(7+end-3,12);
  expect(mapped.reduce((n,[a,b])=>n+b-a,0)).toBeCloseTo(end-start,12);
});
