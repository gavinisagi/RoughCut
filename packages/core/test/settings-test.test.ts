import { describe, expect, it, vi } from "vitest";
import { testReviewSettings } from "../src/test-review-settings.js";
const cfg = { model: "synthetic-model", apiKey: "synthetic-key", baseUrl: "https://example.invalid/v1" };
const one = { id: 1, verdict: "drop", reason: "重说" };
const two = { id: 2, verdict: "keep", reason: "" };
const response = (content: unknown) => Response.json({ choices: [{ message: { content } }] });
describe("testReviewSettings", () => {
  it("uses the actual review endpoint and maps reordered verdicts to synthetic text", async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => response(JSON.stringify([two, one])));
    const result = await testReviewSettings(cfg, fetcher);
    expect(fetcher.mock.calls[0][0]).toBe(cfg.baseUrl + "/chat/completions");
    const init = fetcher.mock.calls[0][1]!;
    expect(init.headers).toMatchObject({ Authorization: "Bearer " + cfg.apiKey });
    expect(JSON.parse(String(init.body))).toMatchObject({ model: cfg.model, messages: [
      { role: "system" }, { role: "user", content: expect.stringContaining("今天我们讲粗剪。") },
    ] });
    expect(result).toMatchObject({ok:true, model:cfg.model, samples:[one,two]});
  });
  it.each([
    [null, "正文"], ["bad", "解析"], [JSON.stringify([one]), "缺少第 2"],
    [JSON.stringify([one,one]), "重复"], [JSON.stringify([one,two,{...two,id:3}]), "未知"],
    [JSON.stringify([{...one, id:"1"},two]), "未知"], [JSON.stringify([{...one,verdict:"ok"},two]), "建议值"],
    [JSON.stringify([{...one,reason:null},two]), "理由"],
  ])("diagnoses invalid responses", async (content, hint) => {
    expect(await testReviewSettings(cfg, async () => response(content))).toMatchObject({ok:false,message:expect.stringContaining(hint)});
  });
  it.each([401,403,404,429,503])("sanitizes HTTP %s", async status => {
    const result = await testReviewSettings(cfg, async () => new Response(cfg.apiKey,{status}));
    expect(result).toMatchObject({ok:false,message:expect.stringContaining(String(status))});
    expect(JSON.stringify(result)).not.toContain(cfg.apiKey);
  });
  it.each([{baseUrl:"file:///tmp/x"},{apiKey:" "},{model:" "}])("validates before connecting",async fields => {
    const fetcher = vi.fn();
    expect((await testReviewSettings({...cfg,...fields},fetcher)).ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("distinguishes timeout and network failure", async () => {
    const unreachable = async () => { throw new Error(cfg.apiKey); };
    expect(await testReviewSettings(cfg,unreachable)).toMatchObject({message:expect.stringContaining("网络")});
    expect(await testReviewSettings(cfg,unreachable,AbortSignal.abort())).toMatchObject({message:expect.stringContaining("超时")});
  });
});
