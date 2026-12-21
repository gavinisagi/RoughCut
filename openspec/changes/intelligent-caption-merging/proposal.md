# 按成片时间自动合并碎字幕

## Why

一句话常被拆成多条短字幕。逐条合并费时，后续删减还可能留下残句。

## What Changes

- 一键口播在语义剪切后、章节分析前重组字幕并补标点。字幕面板沿用同一过程。完成时显示处理方式与条数变化。

- 在正文删减落定后，用时间、句意连续性和可见字数整理字幕，保护专名、手调和有效停顿。
- 预览、字幕编辑、章节输入与导出复用最终字幕，保留原始转录和词时。
- 界面验收覆盖多段合并、长句重分、保留间隔、手动覆盖、保存重开及导出对照。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `subtitle-editing`：按成片时间自动合并碎字幕。

## Impact

projectCues、字幕检查器和导出消费者。兼容 merge-subtitle-into-previous；复用当前审查模型选择 Whisper 边界，保留已定稿语音。 参见 [PRD D024](../../../docs/PRD.md) 与 [交付进度](../../../docs/STATUS.md)。
