## Context
cut 已负责分析、导出和报告落盘。Agent 仅需知道如何调用及读取产物。
## Goals / Non-Goals
提供单进程本地命令和可解析结果。桌面工程编辑沿用独立工作流。
## Decisions
capabilities 返回命令示例。cut --result 成功时根据导出器实际返回值构造清单；失败时在 CLI 边界返回错误与非零退出码。完整报告与结果清单分别使用各自的版本约定。
## Risks / Trade-offs
纯音频输入的主输出也可能被导出器归入音频字段，验收必须覆盖。
![输入素材经过 roughcut cut 导出成片和报告](assets/cli.png)

生成 Skill：imagegen
