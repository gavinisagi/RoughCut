# subtitle-styles Specification

## Purpose

TBD - created by archiving change add-subtitle-styles. Update Purpose after archive.

## Requirements

### Requirement: 预览里选择和调整字幕样式
桌面端 SHALL 提供样式预设及字体、字号、字色、描边、半透明底板的调整，并即时反映到当前字幕。

#### Scenario: 暂停在有字幕的帧
- **WHEN** 用户更换预设或单独调整一个属性
- **THEN** 当前帧显示新的样式，播放位置和字幕段起止保持原值

#### Scenario: 恢复默认与重新启动
- **WHEN** 重启应用或点击恢复默认
- **THEN** 重启恢复上次选用的本机样式，恢复默认则回到系统无衬线白字深描边

### Requirement: 本机字体与安全区
系统 SHALL 离线加载已下载字体并按实际使用字体重新计算字幕布局。

#### Scenario: 竖屏长句混排
- **WHEN** 对含中文、英文及数字的长句调整字号和字体
- **THEN** 各页最多两行，完整显示在有效画面安全区，第二行、描边及底板不被裁切

#### Scenario: 字体缺失或加载失败
- **WHEN** 选择的本机字体缺失或不可读
- **THEN** 提示已使用系统字体，并以实际回退字体重新测量，播放和字幕预览继续可用
