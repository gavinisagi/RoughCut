# subtitle-editing Specification

## Purpose

规定桌面剪辑中的Edit a timed caption、Replace across captions、Render corrected subtitles，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Edit a timed caption
编辑器 SHALL 支持单条修改，立即更新暂停或播放中的字幕，保留原始转写与剪辑时间。

#### Scenario: Correct or clear the current cue
- **WHEN** 作者修改当前字幕或清空文字
- **THEN** 播放器随输入显示新文字或隐藏空字幕，保存重开可恢复编辑

### Requirement: Replace across captions
编辑器 SHALL 对当前工程所有字幕执行字面替换，并显示匹配次数。

#### Scenario: Repeated product name
- **WHEN** 两条字幕共出现三次同一专名，作者执行全部替换
- **THEN** 三处均更新，其他文字保持原样，查找为空时不能执行

### Requirement: Render corrected subtitles
系统 SHALL 让预览与导出的字幕共用显示文字和保留区间。

#### Scenario: Export corrected captions after trimming
- **WHEN** 作者导出有字幕的视频，包括没有剪点的视频
- **THEN** MP4 字幕轨显示修正后的文字，跳过删除区间及空字幕，保留原音画同步
