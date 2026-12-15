import {describe,expect,it,vi} from "vitest";
import {DEFAULT_PARAMS,roughStageChild,uncutPlan,type SpeechSegment} from "@roughcut/core/pure";
import type {SemanticAnchor} from "@roughcut/core";
import {sentenceCandidates,auditionParts} from "./filler-cuts";
import {assessEdits,semanticInput} from "./semantic-candidates";
import {autoSpokenCuts} from "./auto-spoken-cuts";
import {projectCues} from "./project-captions";
import {project,type Project} from "./project";
import {recordEdit,restoreEdit} from "./timeline-history";

vi.mock("./store",()=>({useStore:{getState:()=>({settings:{}})},llmConfigOf:()=>"codex"}));
import {reviewTogether,result} from "./unified-review";

function setup(text="我先|打开，|我先|打开|页面"){
  const plan=uncutPlan({path:"voice.wav",format:"wav",durationSec:10,sizeBytes:1,audio:null,video:null},DEFAULT_PARAMS);
  const words=text.split("|").map((text,i)=>({text,start:i+1,end:i+1.2}));
  const row:SpeechSegment={id:1,start:1,end:words.at(-1)!.end,words,text:words.map(w=>w.text).join(""),dropped:false};
  plan.transcript={engine:"test",segments:[row],reviewedBy:null,timingSource:"whisper"};
  const p:Project={assets:[],selected:"m",clips:[{id:"m",asset:"voice",plan}],
    backgrounds:[{id:"bg",kind:"video",path:"screen.mov",start:0,from:0,to:10,holds:[]}]};
  const peaks=new Float32Array(2000);
  const wave={peaks,hop:.01};
  const sentences=()=>sentenceCandidates(p,["m"]);
  const assess=(...edits:SemanticAnchor[])=>assessEdits(p,sentences(),edits,new Map([["voice.wav",wave]]));
  const item={id:0,anchor:row.text!,reason:"重说"};
  const drop:SemanticAnchor={...item,drop:[1,2],keep:{id:0,anchor:row.text!,span:[3,5]}};
  const gap:SemanticAnchor={...item,gap:1};
  return {p,row,plan,peaks,assess,item,drop,gap,sentences};
}

describe("semantic edit safety",()=>{
  it("uses the first occurrence, ripples screen and captions and restores them in one operation",async()=>{
    const {p,assess,drop}=setup("我先|打开|我先|打开|页面");
    const saved=JSON.stringify(p);
    const rows=assess(drop,drop);
    expect(rows).toHaveLength(1);
    expect(rows[0].safe).toBe(true);
    const cut=rows[0].cut;
    expect(auditionParts(p,cut,false)[0].end).toBeCloseTo(3.4);
    const {next,count}=autoSpokenCuts(p,[cut]);
    expect(count).toBe(1);
    expect(projectCues(next.clips,next.captionChanges).map(c=>c.text)).toEqual(["我先打开页面"]);
    expect(next.backgrounds[0].cuts).toEqual([[1,2.2]]);
    expect(JSON.stringify(p)).toBe(saved);
    let current=next;
    recordEdit({valid:()=>true,apply:redo=>{current=redo?next:p;}});
    await restoreEdit(false);expect(current).toEqual(p);
    await restoreEdit(true);expect(current).toEqual(next);
  });
  it("shortens only residual room tone in the middle and preserves every word",()=>{
    const {assess,gap,p,row}=setup();
    const [r]=assess(gap);
    expect(r.safe).toBe(true);
    expect(r.cut.start).toBeCloseTo(1.35);expect(r.cut.end).toBeCloseTo(1.85);
    const {next}=autoSpokenCuts(p,[r.cut]);
    expect(next.clips[0].plan!.stats.removedDuration).toBe(.5);
    expect(projectCues(next.clips,next.captionChanges)[0].text).toBe(row.text);
    row.words![1].start=1.5;
    expect(assess(gap)[0].safe).toBe(false);
  });
  it("blocks emphasized, missing, corrected ambiguously, voiced and vetoed ranges",()=>{
    const emphasis=setup("非常|非常|重要");
    expect(emphasis.assess(emphasis.gap)[0].safe).toBe(false);
    const {row,plan,assess,peaks,gap,drop}=setup();
    peaks[320]=.2;expect(assess(gap)[0].cut.listenOnly).toBe(true);
    peaks.fill(0);peaks.fill(.5,180,210);expect(assess(drop)[0].safe).toBe(false);
    peaks.fill(0);
    plan.cuts.push({id:1,kind:"pause",pause:[1.2,2],remove:[1.35,1.85],removedDuration:.5,enabled:false});
    expect(assess(gap)[0].safe).toBe(false);
    expect(roughStageChild(plan,plan.input).cuts[0].enabled).toBe(false);
    plan.cuts=[];row.captionParts=["我先打开，","","我先","打开","页面"];
    expect(assess(drop)[0].cut.listenOnly).toBe(true);
    row.captionParts=undefined;row.words=undefined;
    expect(assess(drop)[0].cut.listenOnly).toBe(true);
  });
  it("keeps all protected words even if a conflicting suggestion arrived first",()=>{
    const {assess,drop,item}=setup();
    const rows=assess({...item,legacy:true},drop);
    expect(rows.map(r=>r.safe)).toEqual([false,true]);
    expect(rows[0].cut.listenOnly).toBe(true);
  });
  it("will not stitch across an earlier cut or alter an already adjusted caption",()=>{
    const {p,assess,gap,plan}=setup();
    plan.confirmedStage={sourceKeep:[[0,1.6],[2,10.4]],original:"voice.wav",originalMedia:plan.input,parentPath:"voice.wav",keep:[[0,10]]};
    expect(assess(gap)[0].safe).toBe(false);
    plan.confirmedStage=undefined;
    p.captionChanges={removed:[{clip:"m",id:1,start:1,end:6}],notes:[{key:"custom",start:1,end:6,text:"手改字幕"}]};
    expect(autoSpokenCuts(p,[assess(gap)[0].cut]).next).toBe(p);
  });
  it("checks all row anchors against the captured project before publishing",async()=>{
    const {p,sentences,drop}=setup();
    expect(semanticInput(p,sentences())[0].words).toHaveLength(5);
    project.setState(p,true);
    const semanticAnchors=vi.fn(async()=>{project.setState({clips:[]});return [drop];});
    vi.stubGlobal("window",{roughcut:{semanticAnchors,trackOverview:async()=>({peaks:new Float32Array(2000),hop:.01})}});
    try{
      await expect(reviewTogether(["m"],()=>{},()=>{})).rejects.toThrow("工程已变化");
      expect(semanticAnchors).toHaveBeenCalledTimes(1);
      expect(result.getState().rows).toEqual([]);
    }finally{vi.unstubAllGlobals();}
  });
});
