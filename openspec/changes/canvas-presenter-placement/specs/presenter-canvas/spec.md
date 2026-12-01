## ADDED Requirements

### Requirement: Place a circular presenter in a selected interval
系统 SHALL 使用画布直接编辑选区中的人像取景、背景及圆窗位置。

#### Scenario: Add an image behind a presenter
- **WHEN** 作者选择口播的一段时间，圈定脸部，再选择背景图并将圆窗拖到左上方
- **THEN** 保存后仅该段使用指定背景和左上方圆窗，预览和导出使用相同取景

#### Scenario: Use a different placement for a second clip
- **WHEN** 作者在另一段添加视频背景并移动或缩放圆窗
- **THEN** 第一段保持原构图，各自保留口播音频，重开可继续调整

#### Scenario: Restore previous layouts
- **WHEN** 打开只有全局圆窗参数的已有编排
- **THEN** 各段继承原构图，新编辑只作用于选中的片段
