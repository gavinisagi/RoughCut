## Why

内容审查中可能只显示「全部 1」和 00:00，整篇口播挤在同一行，无法定位重说片段。现有实现读取 Whisper 的毫秒 offsets，却把文本按最大重叠归入停顿检测得到的语音段。同一个语音段内的多条识别结果会被拼接。截图本身无法判定该次原始输出有多少段。

## What Changes

保留有效的 Whisper 片段和原片时间范围，在审查列表按段显示、试听并生成建议。缺少时间依据时明确说明限制。首版以 Whisper 片段为单位，无逐字时间戳或字幕导出需求。

## Capabilities

### New Capabilities
- `timed-transcript-review`: 在源时间线上按识别片段审查内容。

### Modified Capabilities

无既有规格变更。

## Impact

涉及 core 转写对齐、桌面内容审查、CLI 计划和旧计划兼容。需单独验证停顿剪辑与用户确认的删除区间。
