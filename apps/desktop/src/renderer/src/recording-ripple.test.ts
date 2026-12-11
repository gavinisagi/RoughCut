import {expect,it} from "vitest";
import {backgroundParts,clipEnd,addManualCut,DEFAULT_PARAMS,uncutPlan,type MediaInfo} from "@roughcut/core/pure";
import {linkRecording,projectRecordings,rippleBackgroundVideo} from "./recording-links";
import type {Project} from "./project";

it("ripples across the start of a placed recording, with or without an explicit link",()=>{
  const media:MediaInfo={path:"main.mp4",format:"mp4",durationSec:10,sizeBytes:1,video:null,audio:null};
  const plan=uncutPlan(media,DEFAULT_PARAMS);
  const clip={id:"main",asset:"asset",plan};
  for(const linked of [false,true]){
    const block={id:"screen",recordingId:linked?"screen":undefined,kind:"video" as const,
      path:"screen.mp4",start:5,from:0,to:10,visibleDuration:10,holds:[]};
    const before:Project={clips:[clip],assets:[],selected:clip.id,backgrounds:[block],
      recordingLinks:linked?[linkRecording(block,[clip])]:undefined};
    const {backgrounds}=rippleBackgroundVideo(before,[{...clip,plan:addManualCut(plan,3,7)}]);
    expect(backgrounds).toEqual([{...block,start:3,offset:0,cuts:[[0,2]],visibleDuration:8}]);
  }
});

it("keeps aligned tails aligned when the committed rough stage changes the source clock",()=>{
  const media:MediaInfo={path:"main.mp4",format:"mp4",durationSec:10,sizeBytes:1,video:null,audio:null};
  const plan=uncutPlan(media,DEFAULT_PARAMS);
  const clip={id:"main",asset:"asset",plan};
  const block={id:"screen",kind:"video" as const,path:"screen.mp4",start:0,from:0,to:10,holds:[]};
  const before:Project={clips:[clip],assets:[],selected:clip.id,backgrounds:[block]};
  const next=uncutPlan({...media,durationSec:8},DEFAULT_PARAMS);
  next.confirmedStage={original:media.path,originalMedia:media,sourceKeep:[[0,4],[6,10]],parentPath:media.path,keep:[[0,4],[6,10]]};
  const track=rippleBackgroundVideo(before,[{...clip,plan:next}]);
  expect(track.backgrounds).toHaveLength(1);
  const [cut]=track.backgrounds;
  expect(cut.id).toBe(block.id);
  expect(cut.cuts).toEqual([[4,6]]);
  expect(clipEnd(cut)).toBe(8);
  expect(backgroundParts(cut).map(({start,end})=>[start,end])).toEqual([[0,4],[6,10]]);
});

it("retains a linked recording's tail beyond the presenter after a cut",()=>{
  const media:MediaInfo={path:"main.mp4",format:"mp4",durationSec:10,sizeBytes:1,video:null,audio:null};
  const plan=uncutPlan(media,DEFAULT_PARAMS), clip={id:"main",asset:"asset",plan};
  const block={id:"screen",recordingId:"screen",kind:"video" as const,path:"screen.mp4",start:0,from:0,to:12,holds:[]};
  const projected=projectRecordings([block],[linkRecording(block,[clip])],[{...clip,plan:addManualCut(plan,3,5)}]);
  expect(clipEnd(projected.at(-1)!)).toBe(10);
  expect(projected.at(-1)!.offset).toBe(5);
});
