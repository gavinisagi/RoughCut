# review-layout Specification

## Purpose

TBD - created by archiving change unblock-semantic-selection. Update Purpose after archive.

## Requirements

### Requirement: 随时进入精剪
右栏 SHALL 保持三个阶段入口可见，为当前阶段提供独立滚动的列表。

#### Scenario: 长校对列表切换到已有精剪结果
- **WHEN** 有 212 段转录、24 条校对建议、29 个精剪候选，用户从校对列表任意位置选择精剪
- **THEN** 一次操作显示已有结果、筛选器和至少一条完整可操作候选；无需收起校对、滚过剩余建议或重新分析。左侧预览与时间线保持就位。

### Requirement: 选择、试听和恢复优先
精剪完成后 SHALL 优先显示已剪及待试听数量、候选列表，把重新分析设为次要操作。

#### Scenario: 试听与恢复
- **WHEN** 用户试听接缝、恢复已剪片段，切换完整转录再返回
- **THEN** 选择、剪辑状态和数量一致，可定位刚操作的候选；切回校对时已采用修改和浏览位置保留。

### Requirement: 校对行可扫描
每行 SHALL 优先展示原词、建议词、时间与采用状态，以文字区分待确认和已采用，理由按需展开，试听与撤销之间留出间隔。

#### Scenario: 窄栏与键盘
- **WHEN** 在最小及常规窗口调整右栏宽度，通过键盘切换阶段和逐条操作
- **THEN** 长术语及理由可换行；焦点可见且随操作进入视区，能够完成试听、恢复和返回；零候选显示空状态。
