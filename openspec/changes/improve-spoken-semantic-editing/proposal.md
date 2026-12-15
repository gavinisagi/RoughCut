# 减少重说和句内停顿的人工修剪

## Why

整行删除无法处理同一行里的废弃起句。已经听清的重复和残余停顿仍需逐个修剪。

## What Changes

- 用整行原文校验上下文，允许一次语义审查指定行内词段、跨行重说及可收紧的词间空隙。
- 以历史问题的合成复现为验收集，明显重复和应收紧停顿分别至少解决 90%。复杂漏听交人工。
- 界面验收覆盖已剪与保留原因、原声试听、模型失败、无建议、撤销及重做。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `spoken-edit-card`：减少重说和句内停顿的人工修剪。

## Impact

桌面语义模型协议、词界定位、波形检查与审查结果。承接 unified-spoken-review，保留原整行响应兼容；不引入二次 Whisper。 参见 [PRD D023](../../../docs/PRD.md) 与 [交付进度](../../../docs/STATUS.md)。
