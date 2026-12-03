## Why

作者在上方波形定位后，还要判断下方主轨的「分割片段」将作用于哪一段。素材卡、阶段折叠栏和多层页签占用了本应留给画面、声音和审查结果的空间。一次手动剪辑应该能在同一条轨上从定位走到试听和撤销。

## What Changes

主轨统一承载缩略帧、放大波形、播放头、片段分割及范围剪辑；素材库改用紧凑行。把粗剪和精剪集中到右侧检查器，将项目保存与阶段保存放到右上角并标明作用范围。字幕样式支持点外关闭。采用合成项目对照空轨、单选、多选、已剪接缝、区间试听与撤销、批次部分失败、字幕弹层和窄窗布局。

## Capabilities

### New Capabilities
- `desktop-edit-workspace`：贯穿主轨、素材库、预览和检查器的桌面交互契约。

## Impact

影响 Electron 渲染器 App、Timeline、ProjectTrack/TrackStrip、TrimWorkspace、StageBar、ParamsPanel、ReviewPanel、BatchPanel、SubtitleStyle 和 TopBar。复用粗剪、审查、时间映射、阶段历史和导出流程。已有工程照常打开。关联 PRD D016。
