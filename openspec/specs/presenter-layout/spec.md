# presenter-layout Specification

## Purpose

规定桌面剪辑中的Presenter composition、Hold selected frames、Reproducible output，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Presenter composition
系统 SHALL 支持全屏口播和素材主画面配圆形口播小窗两种构图。

#### Scenario: 全程口播
- **WHEN** 作者打开旧工程或选择全屏口播
- **THEN** 整段成片以口播视频为主画面，声音与嘴型按粗剪后的时间线同步

#### Scenario: 图片与视频依次说明同一段口播
- **WHEN** 作者选择圆窗模式并依次放入图片和视频
- **THEN** 预览在各自指定的时间展示主素材，同时显示圆形裁切的讲述者，持续播放口播声音，主视频原声默认静音
- **AND** 作者可以调整圆窗位置、大小与取景，未放入素材的区间显示全屏口播

### Requirement: Hold selected frames
系统 SHALL 允许在同一主视频的多个指定源帧上分别增加停留时长，并保持口播连续播放。

#### Scenario: 一段四秒演示对应七秒讲解
- **WHEN** 作者在四秒演示的第一秒和第三秒处分别增加两秒和一秒停留
- **THEN** 主画面共持续七秒，每次定格只停住选中的演示画面，圆窗口型和口播声音继续前进，定格结束后从下一源帧继续播放

#### Scenario: 延长会覆盖下一张图
- **WHEN** 增加停留时长会使演示覆盖已排好的下一张图或超出口播结尾
- **THEN** 编辑器指出冲突位置，保留上次有效排布，允许作者调整

### Requirement: Reproducible output
系统 SHALL 保存编排，并在导出视频中复现预览的构图和时间。

#### Scenario: 重开并导出
- **WHEN** 作者保存混合素材工程，重新打开后导出
- **THEN** 主画面切换、各次定格起止和圆窗位置与预览一致，时间偏差不超过一个输出帧，成片时长与粗剪口播一致
