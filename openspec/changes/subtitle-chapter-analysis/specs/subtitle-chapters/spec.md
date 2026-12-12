# Spec Delta

## Purpose

根据桌面工程当前主轨成片字幕提取可导航的主题章节，以准确的成片时间和简明的内容摘要帮助发布者准备视频平台的章节信息。

## ADDED Requirements

### Requirement: Analyze current subtitles after semantic review

桌面端一键口播剪辑成功完成语义审查并保存自动剪辑后，系统 SHALL 由 Codex 分析当前工程的主轨成片字幕。用户 SHALL 可在章节面板基于现有字幕单独运行章节分析。

#### Scenario: Semantic review completes for selected clips

- **WHEN** 用户对部分片段运行一键口播剪辑，且语义审查成功
- **THEN** 检查器显示「章节分析」，输入为该工程整条主轨在本轮剪辑后的实际可播放字幕，包含已生效的字幕修改和用户手写字幕
- **AND** 章节时间从工程成片起点计算，已剪除的字幕和未采纳的校对建议不进入分析

#### Scenario: Review produces zero cuts or does not complete

- **WHEN** 一键口播剪辑的语义审查成功且无自动剪除项
- **THEN** 章节分析照常进行
- **WHEN** 语义审查失败、取消或未执行
- **THEN** 本轮不自动启动章节分析

### Requirement: Return grounded chapters and short titles

系统 SHALL 按主题组织章节。每章包含成片起始时间、1–11 个可见字符的标题，以及基于对应字幕的一句摘要。起点 SHALL 绑定到合法字幕行，按成片时间严格递增并处于成片范围内。

#### Scenario: Subtitle topics change

- **WHEN** 字幕先介绍工具，再讲换盆步骤，最后讨论养护
- **THEN** 每个生成的章节从对应主题的字幕起点开始，摘要只包含该段字幕支持的信息，标题去除首尾空白后至多 11 个 Unicode 字素簇，内部空格和标点计入

#### Scenario: Empty or single-topic subtitles

- **WHEN** 当前成片没有可分析的字幕
- **THEN** 显示「暂无可用字幕」，且不调用 Codex
- **WHEN** 字幕有内容但缺少可分隔的主题
- **THEN** 显示「内容不足以分章」，且不发布人为拆出的章节

### Requirement: Inspect and copy current chapters

章节面板 SHALL 显示起始时间、标题和摘要，支持点击跳转并复制按时间排序的章节文案。工程重新打开后 SHALL 恢复已保存且仍适用的结果。

#### Scenario: Preview and copy chapters

- **WHEN** 用户点击从成片第 28 秒开始的章节
- **THEN** 预览跳至工程时间 28 秒
- **WHEN** 用户选择「复制章节」
- **THEN** 剪贴板包含按时间排列的时间戳、标题与摘要，便于录入发布平台

### Requirement: Isolate chapter failures and stale results

系统 SHALL 单独处理章节阶段的失败和重试，并在当前字幕或时间映射与分析输入不符时禁用该批结果的跳转和复制。

#### Scenario: Codex fails or returns invalid data

- **WHEN** 章节生成失败、取消或输出校验未通过
- **THEN** 显示章节阶段的状态，保留已经完成的语义审查和剪辑
- **AND** 用户可以从章节面板单独重试

#### Scenario: Caption or timeline changes while analyzing

- **WHEN** 用户在章节分析中或分析后更改有效字幕、裁切、变速或移动主轨片段，使字幕快照发生变化
- **THEN** 旧快照的任务响应不能成为当前结果，已显示的旧结果标为过期并停用跳转和复制
- **AND** 重新分析使用当前快照
