## Why

长片段内重复使用录屏曾同时启动多个相同输入的解码器，进度停在片段起点。

## What Changes

共享录屏输入，报告阶段内进度，在应用退出时回收媒体任务。

## Capabilities

### Modified Capabilities
- `project-timeline`

## Impact
桌面导出和媒体进程生命周期。
