import {afterEach,expect,it,vi} from "vitest";
import {semanticAnchors} from "../src/semantic-anchors.js";
import {runCodexText} from "../src/codex-review.js";

vi.mock("../src/codex-review.js",()=>({runCodexText:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
const rows=["我|我|打开","我|打开|页面","另一个|片段"].map((line,id)=>({
  id,text:line.replaceAll("|",""),dropped:false,start:id*4,end:id*4+3,group:id===2?2:1,
  words:line.split("|").map((text,i)=>({text,start:id*4+i,end:id*4+i+.2}))
}));
const item={id:0,anchor:rows[0].text,reason:"起句"};
const keep={id:0,anchor:item.anchor,span:[2,3]};
const local={...item,drop:[1,1],keep};
const adjacent={...item,drop:[1,3],keep:{...keep,id:1,anchor:rows[1].text,span:[1,3]}};
const gap={id:1,anchor:rows[1].text,reason:"停顿",gap:2};
const reply=(edits:unknown[])=>JSON.stringify({last:2,edits});

it.each(["http","codex"])("sends one ordered request and retains precise anchors via %s",async provider=>{
  const raw=reply([local,adjacent,gap,item]);
  const http=vi.fn(async()=>Response.json({choices:[{message:{content:raw}}]}));
  vi.stubGlobal("fetch",http);
  vi.mocked(runCodexText).mockResolvedValue(raw);
  const edits=await semanticAnchors(rows,provider==="http"?{baseUrl:"https://example.invalid",model:"fixture",apiKey:""}:"codex");
  expect(edits).toEqual([local,adjacent,gap,{...item,legacy:true}]);
  expect(http.mock.calls.length+vi.mocked(runCodexText).mock.calls.length).toBe(1);
  const payload=provider==="http"?JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string).messages[1].content:
    vi.mocked(runCodexText).mock.calls[0][0].split("\n").at(-1);
  expect(JSON.parse(payload)[0]).toMatchObject({words:["我","我","打开"],gaps:[[1,.8],[2,.8]]});
});

it("never degrades invalid spans, anchors or unexpected fields into a row deletion",async()=>{
  const bad=[{...item,gap:0},{...item,gap:3},{...item,drop:null},{...item,other:true},
    {...item,anchor:"我"},{...local,drop:[0,1]},{...local,drop:[1,2]},
    {...local,drop:[1,1.1]},{...local,drop:[1,1,1]},{...local,keep:{...keep,span:[2,4]}},
    {...local,keep:{...keep,anchor:"我"}},{...adjacent,keep:{id:2,anchor:rows[2].text,span:[1,1]}}];
  vi.mocked(runCodexText).mockResolvedValue(reply(bad));
  const result=await semanticAnchors(rows,"codex");
  expect(result).toHaveLength(bad.length);
  expect(result.every(edit=>"invalid" in edit)).toBe(true);
});

it("rejects incomplete rounds and does not infer a gap already at target",async()=>{
  vi.mocked(runCodexText).mockResolvedValueOnce('{"last":0,"edits":[]}').mockResolvedValueOnce(reply([gap]));
  await expect(semanticAnchors(rows,"codex")).rejects.toThrow("不完整");
  expect(await semanticAnchors(rows.map(r=>({...r,targetGap:.8})),"codex")).toEqual([{...item,id:1,anchor:gap.anchor,reason:gap.reason,invalid:true}]);
});
