# Proposal

## Why

已编码成片在主轨交接处出现一帧字幕或头像丢失。工程对应时刻仍要求该图层可见，短暂跳变肉眼可见。

## What Changes

- 保证跨主轨片段和内部切点的同一字幕及人物圆窗按成片时间连续出现。
- 逐帧区分真实的字幕空档、换页、圆窗关闭与导出意外丢帧。
- 用合成素材复现并验证实际编码 MP4，保留同场景对照图。验收真实工程记录的故障时间。

## Capabilities

### New Capabilities

### Modified Capabilities

- `subtitle-styles` 增加烧录字幕跨切点的帧连续性要求。
- `background-track` 增加人物圆窗跨切点的帧连续性要求。

## Impact

桌面字幕分页和图像序列、主轨打包剪辑、FFmpeg 图层合成及整轨拼接。
