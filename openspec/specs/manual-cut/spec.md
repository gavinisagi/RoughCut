# manual-cut Specification

## Purpose

规定桌面剪辑中的Select an exact source interval、Audition and commit a non-destructive cut、Persist edits and render consistent output，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Select an exact source interval
编辑器 SHALL 支持从波形或有时间信息的转写建立可调整的待剪区间。

#### Scenario: 没有转写也可删半句话
- **WHEN** 作者在源波形从 12.4 秒拖到 14.1 秒
- **THEN** 显示两个可调整端点和实际可剪时长，选区建立时剪辑计划保持原值

#### Scenario: 文字只定位到实际出现的位置
- **WHEN** 作者选中重复台词的第二次出现
- **THEN** 有词级时间戳时定位第二次出现的词范围，仅有段级时间戳时标示段级精度并要求作者在波形确认边界

### Requirement: Audition and commit a non-destructive cut
编辑器 SHALL 允许试听剪后衔接、提交手动删除并独立恢复该次操作。

#### Scenario: 与停顿剪辑重合
- **WHEN** 已剪掉源时间 13 至 13.5 秒，作者选中 12.4 至 14.1 秒并试听
- **THEN** 临时播放从选区前跳到选区后，提交后成片再缩短 1.2 秒，撤销恢复这 1.2 秒并保留原停顿剪辑

#### Scenario: 无有效保留内容
- **WHEN** 选区为空、完全位于已删除范围内，或提交后会清空整条成片
- **THEN** 禁用提交并说明原因

### Requirement: Persist edits and render consistent output
系统 SHALL 在重算、保存重载、紧凑预览与导出中使用相同的手动剪辑记录。

#### Scenario: 重算并重新打开计划
- **WHEN** 作者调整停顿参数后保存并重新加载计划
- **THEN** 手动区间及启用状态仍可恢复，旧版本计划按零条手动剪辑载入

#### Scenario: 同步输出
- **WHEN** 手动剪掉一段带字幕和主画面素材的口播并导出
- **THEN** 预览和导出跳过同一段口播，后续画面和字幕跟随剩余声音，切点时间偏差不超过一个输出帧
