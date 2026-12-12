# Spec Delta

## ADDED Requirements

### Requirement: Merge a caption into the preceding caption

主轨字幕编辑器 SHALL 允许作者把选中的一条字幕合并到成片时间顺序中紧邻的上一条。结果保留上一条开始时间，结束时间取两条中较晚者，并按原顺序拼接内容。合并 SHALL 作为一项工程字幕编辑保存和撤销。

#### Scenario: Merge a sentence split across two cues

- **WHEN** 作者在 `0:07.470–0:08.280` 的「花盆」上点击「合并到上一条」，上一条为 `0:04.220–0:07.300` 的「先准备一个适合的」
- **THEN** 两条变为一条 `0:04.220–0:08.280` 的「先准备一个适合的花盆」，合并后的字幕覆盖原间隙，成片音画与剪辑点不变
- **AND** 预览、保存后重开和 SRT 导出均使用合并后的文字与时间

#### Scenario: Overlapping subtitles and word boundaries

- **WHEN** 上一条原本结束得更晚，或两段拉丁文字直接相接会粘成一个词
- **THEN** 合并后的字幕保留更晚的结束时间，并在拉丁文字或数字的接缝补一个空格

#### Scenario: Undo and redo

- **WHEN** 作者撤销或重做刚完成的合并
- **THEN** 一次撤销恢复两条原字幕与各自时间，一次重做恢复合并结果

#### Scenario: The preceding caption cannot be identified safely

- **WHEN** 当前字幕是第一条，或正在按文字筛选字幕
- **THEN** 合并操作不可用
