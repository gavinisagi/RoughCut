## Why

保存 Base URL、API Key 和模型名后，用户要导入素材、转写并发起审查才能知道配置是否可用。HTTP 200 也可能只包含普通聊天文本，无法生成逐段审查建议。

## What Changes

在桌面设置的「AI 审查」区域增加「测试 LLM」。使用表单当前值发起一次真实的小样本审查，展示模型返回的建议，并指出失败环节。用户可直接修改、重试，再决定是否保存。

## Capabilities

### New Capabilities
- `llm-settings-test`：验证 OpenAI 兼容接口对 RoughCut 分段审查协议的支持。

### Modified Capabilities

无既有规格变更。

## Impact

涉及桌面设置、preload/main IPC 和 core HTTP 审查请求。使用两段固定合成文本，无需导入素材。Codex CLI 调试和离线相似度规则沿用原流程。
