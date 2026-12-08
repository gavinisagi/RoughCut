import {t} from "../interface-language";
import { useRef, useState } from "react";
import type { ReviewTestResult } from "@roughcut/core";
import { httpReviewConfig, useStore } from "../store";

import {modelHealth,detectModels} from "../model-health";
import {ModelConnection} from "./ModelConnection";

export function SettingsDialog() {
  const health=modelHealth();
  const settings = useStore((s) => s.settings);
  const saveSettings = useStore((s) => s.saveSettings);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const [section,setSection]=useState<"llm"|"audio">("llm");
  const [form, setForm] = useState(settings);

  const generation = useRef(0);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ReviewTestResult | null>(null);
  const editLlm = (field: "llmBaseUrl" | "llmKey" | "llmModel", value: string) => {
    generation.current++;
    setTesting(false);
    setResult(null);
    setForm({ ...form, [field]: value });
  };
  const test = async () => {
    const id = ++generation.current;
    setTesting(true);
    setResult(null);
    try {
      const response = await window.roughcut.testLlm(form.reviewProvider === "codex" ? "codex" : httpReviewConfig(form));
      if (id === generation.current) setResult(response);
    } catch {
      if (id === generation.current) setResult({ ok: false, message: t("无法启动测试，请重新打开设置后重试。") });
    } finally {
      if (id === generation.current) setTesting(false);
    }
  };

  const commit = () => {
    saveSettings(form);
    setSettingsOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="modal settings-dialog" onClick={(e) => e.stopPropagation()}>
        <header className="settings-title"><h3>{t("模型配置")}</h3><nav><button className="btn" aria-pressed={section==="llm"} onClick={()=>setSection("llm")}>{t("语义模型")}</button><button className="btn" aria-pressed={section==="audio"} onClick={()=>setSection("audio")}>{t("本地转录")}</button></nav></header>
        <section hidden={section!=="audio"}>

        <h4 className="settings-group">{t("转录（whisper.cpp）")}</h4>
        <label className="field">
          <span>{t("Whisper 程序路径")}</span>
          <input
            value={form.whisperCli}
            spellCheck={false}
            placeholder={t("自动探测，或填写本机路径")}
            onChange={(e) => setForm({ ...form, whisperCli: e.target.value })}
          />
        </label>
        <label className="field">
          <span>{t("Whisper 模型路径")}</span>
          <input
            value={form.whisperModel}
            spellCheck={false}
            placeholder={t("自动探测，或填写本机路径")}
            onChange={(e) => setForm({ ...form, whisperModel: e.target.value })}
          />
        </label>
        <label className="field">
          <span>{t("语言（auto 自动检测）")}</span>
          <input
            value={form.language}
            spellCheck={false}
            onChange={(e) => setForm({ ...form, language: e.target.value })}
          />
        </label>

        </section><section hidden={section!=="llm"}><ModelConnection/><div className="provider-list">
          {(["codex","http"] as const).map(provider=><div key={provider} data-state={health[provider].status}>
            <div><strong>{provider==="codex"?"Codex":settings.llmModel}</strong><small>{t(health[provider].message)}</small></div>
            {health[provider].status==="failed"||provider==="codex"&&health.codex.status==="skipped"?
              <button className="btn small" onClick={()=>detectModels(httpReviewConfig(settings))}>{t("重新检测")}</button>:
              provider==="http"&&health.http.status==="skipped"&&<button className="btn small" onClick={()=>{setForm({...form,reviewProvider:"http"});requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(".settings-dialog input[type=password]")?.focus());}}>{t("配置")}</button>}
          </div>)}</div><h4 className="settings-group">{t("语义审查服务")}</h4>
        <label className="field">
          <span>{t("模型提供方")}</span>
          <select value={form.reviewProvider} onChange={e => {
            generation.current++;
            setTesting(false);
            setResult(null);
            setForm({ ...form, reviewProvider: e.target.value === "codex" ? "codex" : "http" });
          }}>
            <option value="http">{t("OpenAI 兼容接口")}</option>
            <option value="codex">{t("Codex（本机登录）")}</option>
          </select>
        </label>
        {form.reviewProvider === "codex" ? (
          <p className="param-note">{t("使用本机 Codex 登录态，将分段转写发送给 Codex 审查。")}</p>
        ) : (<>
        <label className="field">
          <span>{t("Base URL（例如 https://api.deepseek.com/v1）")}</span>
          <input
            value={form.llmBaseUrl}
            spellCheck={false}
            placeholder="https://api.deepseek.com/v1"
            onChange={(e) => editLlm("llmBaseUrl", e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t("API Key（仅保存在本机）")}</span>
          <input
            type="password"
            value={form.llmKey}
            spellCheck={false}
            onChange={(e) => editLlm("llmKey", e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t("模型名——审查是轻任务，选快速模型（deepseek-chat / gemini-flash / qwen-turbo 级），避免 reasoner / pro 等慢速思考模型")}</span>
          <input
            value={form.llmModel}
            spellCheck={false}
            placeholder="deepseek-chat"
            onChange={(e) => editLlm("llmModel", e.target.value)}
          />
        </label>
        </>)}
        <section className="model-test-card"><strong>{t("样例审查")}</strong>
        <button type="button" className="btn" disabled={testing||(form.reviewProvider==="http"&&!form.llmKey.trim())} onClick={test}>
          {testing ? t("测试中…") : t("测试 LLM")}
        </button>
        <div className={"llm-test-feedback" + (result?.ok === false ? " is-error" : "")} role="status" aria-live="polite">
          {testing ? t("正在等待审查回包…") : result?.ok ? (
            <>
              <strong>{t("测试通过 · ")}{result.model}{t(" · 2/2 段")}</strong>
              <ol>{result.samples.map(sample => (
                <li key={sample.id}>{sample.text} — {{ keep: t("保留"), drop: t("建议删除"), review: t("建议复听") }[sample.verdict]}
                  {sample.reason && " · " + sample.reason}</li>
              ))}</ol>
            </>
          ) : result ? t("测试失败 · ") + t(result.message) : t("用两段示例口播测试当前配置。")}
        </div>
        </section>
        {form.reviewProvider === "http" && <p className="param-note">{t("填写 API Key 后可分析转录；本地转录可独立使用。")}</p>}

        </section><div className="modal-actions">
          <button className="btn" onClick={() => setSettingsOpen(false)}>{t(" 取消 ")}</button>
          <button className="btn primary" onClick={commit}>{t(" 保存 ")}</button>
        </div>
      </div>
    </div>
  );
}
