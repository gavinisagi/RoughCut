import {describe, expect, it} from "vitest";
import {parseChapters, validChapterTitle} from "../src/chapters.js";

const input = {duration: 45, rows: [
  {id: 5, start: 0.125, end: 8, text: "介绍花盆"},
  {id: 6, start: 28.125, end: 30, text: "开始换盆"},
  {id: 7, start: 28.125, end: 32, text: "填土压实"},
  {id: 8, start: 45, end: 46, text: "越界数据"},
]};
const first = {id: 5, title: "准备工具", summary: "介绍花盆。"};
const second = {id: 6, title: "换盆步骤", summary: "展示换盆。"};
const response = (chapters: unknown[]) => JSON.stringify({status: "ready", last: 8, chapters});

describe("chapter output", () => {
  it("uses the exact projected times and supports an explicit single-topic result", () => {
    expect(parseChapters(response([first, second]), input).map(({start}) => start)).toEqual([0.125, 28.125]);
    expect(parseChapters('{"status":"insufficient","last":8,"chapters":[]}', input)).toEqual([]);
  });

  it("counts grapheme clusters, spaces and punctuation including mixed-language titles", () => {
    expect(validChapterTitle("  👩🏽‍🌾é换盆工具操作 1!  ")).toBe(true);
    expect(validChapterTitle("👩🏽‍🌾é换盆工具操作 1!!")).toBe(false);
    expect(validChapterTitle("换盆\n步骤")).toBe(false);
  });

  it.each([
    [first, {...second, id: 100}],
    [second, first],
    [second, {...first, id: 7}],
    [first, {...second, id: 8}],
    [first, {...second, title: "甲乙丙丁戊己庚辛壬癸子丑"}],
    [first, {...second, summary: " "}],
    [first],
  ])("rejects malformed or unordered chapter boundaries", (...chapters) => {
    expect(() => parseChapters(response(chapters), input)).toThrow("章节结果格式无效");
  });

  it("rejects responses that do not acknowledge the final subtitle", () => {
    expect(() => parseChapters('{"status":"insufficient","last":6,"chapters":[]}', input)).toThrow();
  });
});
