## Review details

Render the recorded one-click result in the existing Review stage. Use its run scope to decide which clips can show the result. The individual AI workflow continues to use its transcript-backed panel.

截图来源：RoughCut 0.3.0。参考图来自联合审查规格的合成素材回归，实测图来自本变更的隐藏 Electron 验收构建。

| 设计参考 | 实际运行 |
| --- | --- |
| ![联合审查记录展示保留项及试听入口](assets/review-reference.png) | ![审查页签内显示保留项、原因及试听入口](assets/joint-review.png) |

用合成素材执行一键口播剪辑，打开「AI 剪辑 → 查看详情 → 审查」。实测图中的记录移到了审查页签内部。回归也覆盖零候选提示及切换到校对再返回的行为。
