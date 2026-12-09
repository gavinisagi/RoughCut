## Why

保存出的 JSON 可以继续编辑，但空编辑器只突出素材导入，用户难以发现工程入口，重启后也需要再次寻找文件。背景视频同样需要能在轨道上直接找到裁剪操作。

## What Changes

- 首页展示「导入项目」和「最近项目」，编辑时通过项目菜单打开或关闭项目。
- 在背景视频片段两端提供可发现的裁剪手柄。

## Capabilities

### New Capabilities
- `project-library`: 本机最近工程、导入与关闭。

### Modified Capabilities
- `background-track`: 背景视频片段的轨道边缘裁剪交互。

## Impact

桌面编辑器、项目文件选择与本地记录、时间线交互、中英文界面和桌面回归测试。

The editor also supports playhead splitting on the background lane and reversible splitting on both lanes.
