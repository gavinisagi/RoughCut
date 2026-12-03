# 精剪、粗剪与主轨交互
截图来源：既有仓库设计稿与 Electron 渲染器合成素材实测。

| 区域 | 原设计 | 实测 |
| --- | --- | --- |
| 画面编排 | ![定位、圈脸与放置](assets/placement-target.png) | ![当前时段、预览与编排控件](assets/arrange.jpg) |
| 模型设置 | ![模型测试目标](assets/settings-target.jpg) | ![语义模型配置与样例审查](assets/settings.jpg) |

精剪将逐步启动改为选择处理深度后启动，检查器仍展示各步骤状态。字幕入口依赖当前实例的转写。

![精剪运行深度](assets/one-click.jpg)

粗剪用红色标出待减区。试听和逐项勾选收在详情内；二次确认才调整主轨与工程记录。

![候选与未缩短的轨道](assets/rough-pending.jpg)

## 顶栏与精剪面板复核

| 目标示意 | Electron 实机 |
| --- | --- |
| ![顶栏、素材库及精剪面板参考](../2026-12-03-align-editor-components/assets/workspace-reference.png) | ![顶栏标志、项目分隔与素材库](assets/compact-library-selected.jpg) |
| 审查列表以片段为单位，预览和采用就近操作 | ![语义审查与批量采用](assets/compact-fine-review.jpg) |

![字幕校对批量采用](assets/compact-proof-adopt.jpg)
![精剪失败后在处理范围下方显示原因](assets/compact-stage-failed.jpg)

三个处理深度直接展示。字幕校对可批量采用明确修正，待确认项逐条处理。语义审查的批量按钮仅处理建议删除且具备可用切点的片段。
