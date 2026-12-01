import { expect, it } from "vitest";
import { applyVerdicts, reviewInstructions } from "../src/review.js";

it.each(["两路一致", "时间或文字不一致，请试听", "Paraformer 未完成，请试听"])(
  "dual-pass recommendations retain source audio: %s", alignment => {
    const rows = ["我今天", "我今天想讲粗剪"].map((text, i) => ({
      id:i+1, start:i, end:i+1, text, alignment, dropped:false,
    }));
    expect(reviewInstructions(rows)).toContain("否定");
    const result = applyVerdicts(rows, [{id:1, verdict:"drop", reason:"重复"}]);
    expect(result[0]).toMatchObject({verdict:"review", dropped:false});
    expect(result[0].reason).toContain("保留第 2 段");
  });
