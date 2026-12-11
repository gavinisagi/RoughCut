import {describe,expect,it} from "vitest";
import {distributeRows,speechSpans} from "./timeline-transcript";
import {DEFAULT_PARAMS,uncutPlan,type MediaInfo} from "@roughcut/core/pure";

const input:MediaInfo={path:"sample.mp4",format:"mov",durationSec:15,sizeBytes:1,audio:null,video:null};
const plan=uncutPlan(input,DEFAULT_PARAMS);
const spans=speechSpans([
  {id:"a",asset:"1",plan:{...plan,keepSegments:[[2,4]]}},
  {id:"b",asset:"2",plan:{...plan,keepSegments:[[8,12]]},speeds:[{start:8,end:12,rate:2}]}
]);
describe("continuous main-track speech",()=>{
  it("maps a phrase across a cut and a speed change once per word",()=>{
    expect(spans.map(s=>[s.from,s.to])).toEqual([[0,2],[2,4]]);
    const rows=distributeRows(spans,[{id:5,start:1,end:3,text:"甲乙",dropped:false,
      words:[{text:"甲",start:1,end:2},{text:"乙",start:2,end:3}]}]);
    expect(rows.get("a")?.[0]).toMatchObject({text:"甲",start:3,end:4});
    expect(rows.get("b")?.[0]).toMatchObject({text:"乙",start:8,end:10});
  });
  it("keeps an untimed crossing phrase once",()=>{
    const rows=distributeRows(spans,[{id:7,start:1.8,end:3,text:"因为",dropped:false}]);
    expect([...rows.keys()]).toEqual(["b"]);
    expect(rows.get("b")?.[0].text).toBe("因为");
  });
});
