# fulltext-review Specification

## Purpose

TBD - created by archiving change codex-fulltext-review. Update Purpose after archive.

## Requirements

### Requirement: 全文语义分析
在选择 Codex 时，桌面端 SHALL 将完整转录一次送给快速模型，仅请求删减和试听候选，并保留现有切口复核。

#### Scenario: 完整结果
- **WHEN** 返回末段号匹配、段号唯一且原文锚点有效的候选集合
- **THEN** 未列段落保留，局部短语候选进入试听，整段删除候选进入声学核验。

#### Scenario: 无效结果
- **WHEN** 模型返回错误末段号、未知段号、重复候选或无效原文
- **THEN** 提示失败并允许重试，保留原剪辑计划。
