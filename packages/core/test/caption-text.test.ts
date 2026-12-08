import { expect,it } from "vitest";
import { captionText, editCaption, replaceCaption } from "../src/caption-text.js";
import { type SpeechSegment } from "../src/types.js";

const row: SpeechSegment = {id:1,start:0,end:2,dropped:false,text:"甲甲",words:[
  {text:"甲",start:0,end:1},{text:"甲",start:1,end:2}]};
it("updates repeated terms literally and retains per-token clipping after reload",()=>{
  const edited = replaceCaption(row,"甲","$&.乙");
  expect(captionText(edited)).toBe("$&.乙$&.乙");
  expect(captionText(JSON.parse(JSON.stringify(edited)),[1,2])).toBe("$&.乙");
  expect(edited.text).toBe("甲甲");
  expect(captionText(replaceCaption(edited,"$&.乙",""))).toBe("");
  expect(replaceCaption(edited,"","x")).toBe(edited);
});
it("supports editing, empty captions and restoring the original",()=>{
  for (const text of ["", "新增", "甲甲乙", "甲乙甲", "A😀乙"]) {
    const edited = editCaption(row,text);
    expect(captionText(edited)).toBe(text);
    expect(editCaption(edited,"甲甲")).toEqual(row);
  }
  expect(captionText(editCaption({...row,words:undefined,text:null},"新的字幕"))).toBe("新的字幕");
});

import {timelineCues} from "../src/timeline-captions.js";
import type {CutPlan} from "../src/types.js";
it("projects retained words once at a split and omits deleted rows",()=>{
  const plan={keepSegments:[[1,2]],transcript:{segments:[row,{...row,id:2,start:3,end:4}]}} as CutPlan;
  expect(timelineCues(plan).map(c=>[c.id,c.text,c.outputStart,c.outputEnd])).toEqual([[1,"甲",0,1]]);
});
it("moves only a confirmed adjoining prefix and preserves the source rows",()=>{
  const right={...row,id:2,start:2,end:4,text:"乙丙",words:[{text:"乙",start:2,end:3},{text:"丙",start:3,end:4}]};
  const plan={keepSegments:[[0,4]],transcript:{segments:[row,right],boundaries:[{previous:1,next:2,prefix:"乙",accepted:true}]}} as CutPlan;
  expect(timelineCues(plan).map(c=>[c.text,c.start,c.end])).toEqual([["甲甲乙",0,3],["丙",3,4]]);
  expect(right.text).toBe("乙丙");
  expect(timelineCues({...plan,keepSegments:[[0,1],[2,4]]}).map(c=>c.text)).toEqual(["甲","乙丙"]);
});

import {projectSubtitles} from "../src/caption-srt.js";
it("exports edited text for each retained instance including gaps and reordered clips",()=>{
  const clip={keepSegments:[[1,2]],stats:{outputDuration:1},transcript:{segments:[row],cueEdits:{"1/1/2":"修订"}}} as unknown as CutPlan;
  const gap={...clip,transcript:undefined,stats:{...clip.stats,outputDuration:2}};
  expect(projectSubtitles([clip,gap,clip]).text).toBe("1\n00:00:00,000 --> 00:00:01,000\n修订\n\n2\n00:00:03,000 --> 00:00:04,000\n修订\n");
  expect(projectSubtitles([gap,clip]).text).toContain("00:00:02,000 --> 00:00:03,000");
});
