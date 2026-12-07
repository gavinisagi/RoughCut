## Why
口播剪辑完成后，用户需要将最终字幕交给其他工具。当前桌面导出入口面向音视频，无法直接交付整条主轨的字幕文件。

## What Changes
导出面板增加「仅字幕」，保存单个 UTF-8 SRT。覆盖可导出、部分片段无字幕、整轨无字幕、取消和写入失败状态。

## Capabilities
### New Capabilities
- `subtitle-only-export`：按当前成片时间线独立导出字幕。

### Modified Capabilities
无。

## Impact
桌面单段与工程导出入口、保存对话框、工程字幕序列化和文件写入。
