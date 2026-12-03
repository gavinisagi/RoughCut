# media-import Specification

## Purpose

TBD - created by archiving change remember-last-import-folder. Update Purpose after archive.

## Requirements

### Requirement: 记住并恢复最近导入目录
桌面端 SHALL 在用户通过原生导入窗口确认选择素材时，将父目录作为当前用户的本地偏好，并在之后的导入窗口中恢复。

#### Scenario: 连续导入并重启
- **WHEN** 用户在目录 A 选择视频，从另一个「导入视频」入口打开窗口，随后在目录 B 选择音频并重启应用
- **THEN** 第二次窗口从 A 打开，重启后的导入窗口从 B 打开

#### Scenario: 浏览后取消或执行其他操作
- **WHEN** 已记住 A，用户浏览到 B 后取消，或拖入其他素材、保存计划、导出成片
- **THEN** 下次打开导入窗口仍从 A 开始

#### Scenario: 首次使用或目录暂不可用
- **WHEN** 当前用户没有记录，或记录指向已删除、离线或不可访问的目录
- **THEN** 导入窗口使用系统默认位置，用户仍能选择素材；若只是暂时离线且未选取其他素材，目录恢复可用后继续从该目录打开
