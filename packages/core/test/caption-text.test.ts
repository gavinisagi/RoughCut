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
