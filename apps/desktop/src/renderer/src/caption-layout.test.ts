import {it,expect} from "vitest";
import {DEFAULT_PARAMS,uncutPlan,addManualCut,splitInstance,subtitleDocument,type SpeechSegment} from "@roughcut/core/pure";
import {displayCues,editCaptions,organizeCaptions,projectCues,checkChanges} from "./project-captions";
import {chapterInput} from "./chapter-snapshot";
import {readProject,type Clip} from "./project";

type Row=[string,number,number,SpeechSegment["words"]?];
const media={path:"test.wav",format:"wav",sizeBytes:1,audio:null,video:null,durationSec:12};
function clip(data:Row[],id="a"){
  const plan=uncutPlan(media,DEFAULT_PARAMS);
  plan.transcript={engine:"test",reviewedBy:null,timingSource:"whisper",segments:
    data.map(([text,start,end,words],i)=>({id:i+1,text,start,end,words,dropped:false}))};
  return {id,asset:id,plan};
}
const arrange=(...rows:Row[])=>{
  const clips=[clip(rows)];
  return projectCues(clips,organizeCaptions(clips));
};
const example:Row[]=[["今天我们",0,1],["来介绍一下",1.05,2],["OpenFilm",2.05,3.5]];
it("groups all three, preserves corrected text and is repeatable without touching the plan",()=>{
  const clips=[clip(example)],source=structuredClone(clips);
  const changes=organizeCaptions(clips);
  expect(projectCues(clips)).toHaveLength(3);
  expect(displayCues(projectCues(clips,changes))).toEqual([{start:0,end:3.5,text:"今天我们来介绍一下 OpenFilm"}]);
  expect(organizeCaptions(clips,changes)).toEqual(changes);
  expect(clips).toEqual(source);
  clips[0].plan.transcript!.segments[1].captionParts=["来展示一下"];
  expect(projectCues(clips,changes)[0].text).toBe("今天我们来展示一下 OpenFilm");
});
it("respects independent sentences and gap, grapheme and speed limits",()=>{
  expect(arrange(["今天结束。",1,3],["明天继续。",3,5])).toHaveLength(2);
  expect(arrange(["今天",1,3],["明天",8,10])).toHaveLength(2);
  expect(arrange(["今天",0,1],["我们",1.30,2])).toHaveLength(1);
  expect(arrange(["今天",0,1],["我们",1.301,2])).toHaveLength(2);
  expect(arrange(["👨‍👩‍👦".repeat(14),0,2],["乙".repeat(14),2,4])).toHaveLength(1);
  expect(arrange(["甲".repeat(15),0,2],["乙".repeat(14),2,4])).toHaveLength(2);
  expect(arrange(["甲乙",0,.2],["丙丁",.2,.4])).toHaveLength(1);
  expect(arrange(["甲乙",0,.2],["丙丁",.2,.399])).toHaveLength(2);
});
it("keeps a proper name together across a real word boundary and preserves siblings on edit",()=>{
  const lead="今天我们来学习怎样使用本地工具完成字幕的制作，";
  const first=lead+"Claude";
  const data:Row[]=[[first,0,4,[{text:lead,start:0,end:3},{text:"Claude",start:3,end:4}]],["Code 的设置",4,6]];
  const clips=[clip(data)],changes=organizeCaptions(clips);
  const rows=projectCues(clips,changes);
  expect(displayCues(rows)).toEqual([{start:0,end:3,text:lead},{start:3,end:6,text:"Claude Code 的设置"}]);
  const edited=editCaptions(clips,changes,rows,[{prior:rows[1]}]);
  expect(projectCues(clips,organizeCaptions(clips,edited)).map(c=>c.text)).toEqual([lead]);
  const long=first+" Code 的设置";
  expect(arrange([long,0,6])[0]).toMatchObject({start:0,end:6,text:long,overBudget:true});
});
it("never guesses a word boundary when timestamps overlap",()=>{
  const a="甲".repeat(15)+"，",b="乙".repeat(15);
  expect(arrange([a+b,0,6,[{text:a,start:0,end:4},{text:b,start:3,end:6}]])).toHaveLength(1);
});
it("preserves manual overrides, removals and partial note review after recut and reload",()=>{
  const clips=[clip([...example,["要删除",5,6],["保留",7,8]])];
  const layout=organizeCaptions(clips),rows=projectCues(clips,layout);
  const edited=editCaptions(clips,layout,rows,[{prior:rows[0],next:{...rows[0],text:"手改"}},{prior:rows[1]}]);
  clips[0].plan=addManualCut(clips[0].plan,2.5,4);
  const changes=organizeCaptions(clips,edited);
  const project=readProject(JSON.parse(JSON.stringify({format:"roughcut-project-v1",assets:[{id:"a",media}],clips,captionChanges:changes})));
  const result=projectCues(project.clips,project.captionChanges);
  expect(result.map(c=>c.text)).toEqual(["手改","保留"]);
  expect(result[0]).toMatchObject({start:0,end:2.5,needsReview:true});
  expect(()=>checkChanges({...changes,layout:[[]]})).toThrow();
});
it("preserves identical distinct words across a source split and deduplicates unsliced text",()=>{
  for(const timed of [false,true]){
    const a=clip([["看看",0,2,timed?[{text:"看",start:0,end:1},{text:"看",start:1,end:2}]:undefined]]);
    const [left,right]=splitInstance(a.plan,1);
    const clips=[{...a,plan:left},{...a,id:"b",captionOrigin:"a",plan:right}];
    expect(displayCues(projectCues(clips,organizeCaptions(clips)))).toEqual([{text:"看看",start:0,end:2}]);
  }
});
it("shares final times across speeds, clips, chapter inputs, overlay and SRT",()=>{
  const clips:Clip[]=[{...clip([["今天",10,12]]),speeds:[{start:0,end:12,rate:2}]},clip([["继续",0,1]],"b")];
  const captionChanges=organizeCaptions(clips);
  const final=displayCues(projectCues(clips,captionChanges));
  expect(final).toEqual([{text:"今天继续",start:5,end:7}]);
  expect(chapterInput({clips,captionChanges}).rows).toEqual([{id:0,...final[0]}]);
  expect(chapterInput({clips})).not.toEqual(chapterInput({clips,captionChanges}));
  expect(subtitleDocument(final).text).toBe("1\n00:00:05,000 --> 00:00:07,000\n今天继续\n");
  expect(subtitleDocument([{text:"x",start:0,end:.0002}]).count).toBe(0);
});

it("never breaks English subwords or fragments an unavoidably fast phrase",()=>{
  expect(arrange(["singularity",0,2,[{text:"singular",start:0,end:.5},{text:"ity",start:1,end:2}]]))
    .toMatchObject([{text:"singularity"}]);
  expect(arrange(["for coding agent",0,1,[{text:"for",start:0,end:.15},{text:" coding",start:.15,end:.65},{text:" agent",start:.65,end:1}]]))
    .toMatchObject([{text:"for coding agent",overBudget:true}]);
  expect(arrange(["今天讲完了",0,1],["明天我们再见",1,2])).toHaveLength(2);
});
