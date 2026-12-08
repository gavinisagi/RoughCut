## Why
Agent 需要发现可用命令，并在一次剪辑完成后直接读取产物位置或失败原因。

## What Changes
新增 capabilities 发现入口与 cut --result 精简结果模式。验收覆盖发现、视频与音频输出、失败退出和旧 JSON 模式。

## Capabilities
### New Capabilities
- `agent-cli-workflow` — 从命令发现到剪辑产物交付。
### Modified Capabilities
无。
## Impact
CLI、双语使用说明与合成素材验收。复用现有 core 导出流程。
