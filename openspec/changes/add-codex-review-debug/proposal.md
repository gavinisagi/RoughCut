## Why

维护者需要用合成转写复现 RoughCut 的 LLM 剪辑建议，区分提示词、模型输出和解析问题。现有 HTTP 审查需要配置兼容接口。

## What Changes

为 CLI 的转写后审查和已有计划审查增加显式选择的 Codex 调试后端，复用已配置的本机 Codex CLI。首版只涉及开发者 CLI，桌面交互沿用现状。

## Capabilities

### New Capabilities
- `codex-review-debug`: 使用 Codex 对分段文本生成可追踪的审查建议。

### Modified Capabilities

无既有规格变更。

## Impact

影响 core 审查逻辑、CLI、合成测试和贡献文档。Codex 为可选工具。转写文本将由用户配置的 Codex 服务处理。
