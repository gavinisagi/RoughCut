## Why

上一版完成了单主轨编辑，但实际组件与目标图存在可观察的差距。素材卡的复选框、缺失的时长角标和常驻删除动作，反映出仅核对区域布局不足以验收桌面工作区。

## What Changes

在 redesign-edit-workspace 之上，逐项对齐素材库、顶栏、监看、检查器、轨道工具和主轨的组件、内容顺序与状态。用右键菜单移除库内素材。保留现有剪辑与工程操作；为目标图之外的状态明确入口与回归要求。

## Capabilities

### Modified Capabilities
- desktop-edit-workspace：新增组件级视觉、操作和比对要求。

## Impact

影响 Electron 渲染层及桌面实机验收。剪辑计划格式、识别模型及导出算法沿用原实现。
