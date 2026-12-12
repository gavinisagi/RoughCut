# Spec Delta

## ADDED Requirements

### Requirement: Preview and export resolve the same background frame

同一已提交工程与同一成片时间，App 的成片预览、单片段导出和整轨导出 SHALL 使用同一有效背景实例及源视频时间。编码采样可以按输出帧时间量化，切点外相同时间的背景源位置误差不得超过一个输出帧或一个源帧中较长的一帧。

#### Scenario: An edited long recording spans main clips

- **WHEN** 长录屏背景含数百个内部删段、非零可见偏移并跨多个主轨实例，作者保存、重新打开并导出整轨
- **THEN** 在同一成片时刻，预览与导出显示同一段录屏的对应画面，经过多次裁切后无累积偏移，主轨字幕与人物画面继续对齐

#### Scenario: Preview and export cross a cut or layer boundary

- **WHEN** 作者定位到背景内部删段的接缝、背景入点或出点、与主轨实例交界以及主轨结束后的背景尾段
- **THEN** 在边界前后取样时，两端匹配同一侧的背景范围，已删源区间的画面不会重新出现，背景空隙与禁用段按当前工程呈现

#### Scenario: Source windows include retiming and reused material

- **WHEN** 工程包含偏移、变速、定格帧，或同一录屏文件在多个区间重复使用
- **THEN** 预览与导出在定格期间显示同一源帧，恢复播放后源时间继续一致，每个区间保持自己的源范围与构图

#### Scenario: Re-export an existing project

- **WHEN** 作者打开既有的已保存工程并重新导出
- **THEN** 已保存的剪辑决定、录屏关联、字幕和背景构图可继续使用，当前预览与新的导出使用一致的时间映射
