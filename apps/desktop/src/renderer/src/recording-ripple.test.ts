import {expect,it} from "vitest";
import {addManualCut,DEFAULT_PARAMS,uncutPlan,type MediaInfo} from "@roughcut/core/pure";
import {linkRecording,rippleBackgroundVideo} from "./recording-links";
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
    expect(backgrounds).toEqual([{...block,start:3,offset:2,visibleDuration:8}]);
  }
});
