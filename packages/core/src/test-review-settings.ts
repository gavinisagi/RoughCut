import { requestReview, reviewArray, type FetchLike, type LlmConfig, type VerdictItem } from "./review.js";

export const reviewTestSamples = ["今天我们讲粗……", "今天我们讲粗剪。"].map((text, i) => ({
  id: i + 1, start: i * 2, end: i * 2 + 1, text, dropped: false,
}));

export type ReviewTestResult =
  | { ok: true; model: string; samples: (VerdictItem & { text: string })[] }
  | { ok: false; message: string };

const samples = reviewTestSamples;
const fail = (message: string): ReviewTestResult => ({ ok: false, message });
const invalid = (detail: string) => fail("已收到响应，审查格式有误：" + detail);

export async function testReviewSettings(config: LlmConfig, fetcher: FetchLike = fetch,
  signal = AbortSignal.timeout(30_000)): Promise<ReviewTestResult> {
  if (!URL.canParse(config.baseUrl) || !["http:", "https:"].includes(new URL(config.baseUrl).protocol))
    return fail("请输入有效的 HTTP 或 HTTPS Base URL。");
  if (!config.apiKey.trim()) return fail("请填写 API Key。");
  if (!config.model.trim()) return fail("请填写模型名。");
  let res: Response;
  try {
    res = await requestReview(samples, config, fetcher, signal);
  } catch {
    return fail(signal.aborted ? "请求超时，请重试或选择更快的模型。" : "网络连接失败，请检查 Base URL 和网络。");
  }
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? "请检查 API Key 和模型访问权限。"
      : res.status === 404 ? "请检查 Base URL 和模型名。"
      : res.status === 429 ? "请检查额度或稍后重试。" : "请检查模型配置或稍后重试。";
    return fail(`HTTP ${res.status} · ${hint}`);
  }
  let items: ReturnType<typeof reviewArray>;
  try {
    const body = await res.json();
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return invalid("缺少消息正文。");
    items = reviewArray(content);
  } catch {
    return signal.aborted ? fail("请求超时，请重试。") : invalid("未能解析审查结果数组。");
  }

  const rows = new Map<number, VerdictItem>();
  for (const item of items) {
    if (!item || !samples.some(s => s.id === item.id)) return invalid("存在未知段号。");
    const id = item.id as number;
    if (rows.has(id)) return invalid(`第 ${id} 段重复。`);
    const verdict = item.verdict;
    if (verdict !== "keep" && verdict !== "drop" && verdict !== "review") return invalid(`第 ${id} 段建议值无效。`);
    if (typeof item.reason !== "string") return invalid(`第 ${id} 段理由必须是文本。`);
    const reason = item.reason.replaceAll(config.apiKey, "•••").slice(0, 160);
    rows.set(id, { id, verdict, reason });
  }
  const missing = samples.find(s => !rows.has(s.id));
  if (missing) return invalid(`缺少第 ${missing.id} 段。`);
  return { ok: true, model: config.model, samples: samples.map(s => ({ ...rows.get(s.id)!, text: s.text })) };
}
