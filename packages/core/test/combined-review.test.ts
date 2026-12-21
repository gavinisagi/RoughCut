import {it,expect,vi} from "vitest";
import {proofreadAndReview} from "../src/proofread.js";
import * as codex from "../src/codex-review.js";
import {DEFAULT_PARAMS,uncutPlan} from "../src/pure.js";

it("shares the transcript, validates both lists and never expands a partial anchor",async()=>{
  const plan=uncutPlan({path:"x",format:"wav",sizeBytes:1,audio:null,video:null,durationSec:6},DEFAULT_PARAMS);
  plan.transcript={engine:"test",reviewedBy:null,segments:["测试案例","重来","新开头"].map((text,i)=>({
    id:i+1,text,start:i*2,end:i*2+2,dropped:false
  }))};
  const proof={last:3,boundaries:[],edits:[{id:1,original:"案例",replacement:"用例",reason:"术语",uncertain:true}]};
  const review={last:3,edits:[{id:2,anchor:"重来",verdict:"review",reason:"重说"},
    {id:3,anchor:"开头",verdict:"drop",reason:"局部"}]};
  const mock=vi.spyOn(codex,"runCodexText").mockResolvedValue(JSON.stringify({proof,review}));
  const run=()=>proofreadAndReview("x",plan,{},"policy",undefined,new AbortController().signal);
  try{
    const reply=await run();
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][0].split("测试案例")).toHaveLength(2);
    expect(reply.fixes[1][0].replacement).toBe("用例");
    expect(reply.verdicts.map(v=>v.verdict)).toEqual(["keep","review","keep"]);
    mock.mockResolvedValueOnce(JSON.stringify({proof,review:{...review,last:2}}));
    await expect(run()).rejects.toThrow("不完整");
    mock.mockResolvedValueOnce(JSON.stringify({proof:{...proof,last:1},review}));
    await expect(run()).rejects.toThrow("不完整");
  }finally{mock.mockRestore();}
});
