## Context

现有 review.ts 负责构造提示词和映射 verdict，CLI reviewTranscript 负责选择 HTTP 或离线规则。审查建议和实际应用删除是两个独立操作。

## Goals / Non-Goals

允许开发者复用 Codex 登录态调试同一组剪辑判断。桌面设置、Codex 登录管理和自动应用删除不在本次范围。

## Decisions

- 新增显式选项 `--review-provider codex`，同时支持 `review --plan` 和 `transcribe --review`。通过 core runner 调用 `codex exec`，以参数数组启动，从 stdin 输入同一套审查规则、段号、时间和文本。
- 使用独立临时工作目录、只读沙箱及非交互执行，取最终消息作为结果。将转录视为数据。不得把原始素材、计划路径或凭据作为提示内容。进程完成、取消或超时后回收临时文件和子进程。
- 按输入的非空文本段严格检查返回的 ID、唯一性、完整性和 verdict 枚举。全部通过后才写入结果并设置 reviewedBy。保留现有 HTTP 容错策略。
- 调试摘要可包含阶段、耗时、返回段数和错误类别。避免输出原文、模型原始回复或凭据；stdout 保留 CLI 现有的机器可读输出。

## Risks / Trade-offs

Codex CLI 版本和登录状态会影响可用性，错误须区分启动、认证、超时与响应解析。真实模型输出不稳定，用模拟进程验证协议，另用合成转写做手动联调。

## 设计示意图

生成 Skill：imagegen

![测试 Codex 并按时间审查建议](assets/design.jpg)
