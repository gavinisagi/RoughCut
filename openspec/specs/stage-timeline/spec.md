# stage-timeline Specification

## Purpose

TBD - created by archiving change fold-saved-cut-layers. Update Purpose after archive.

## Requirements

### Requirement: Fold confirmed cut layers
时间线 SHALL 分别保存静音和语义阶段，并按素材记住已保存的类型。

#### Scenario: Focus on composition
- **WHEN** 作者依次保存静音与语义阶段
- **THEN** 红色静音和黄色语义标记依次隐藏，真实编排区间持续可见，剪辑结果保持生效

#### Scenario: Inspect and restore
- **WHEN** 作者展开一类切段，再点全部不剪
- **THEN** 展开本身不改变计划，全部不剪仅恢复该类切段，其他类型的删除与字幕文字保持有效，作者可以重新勾选并保存

#### Scenario: Reopen saved work
- **WHEN** 重新打开已有阶段的相同素材
- **THEN** 载入当前保存的剪辑结果，已确认图层默认折叠
