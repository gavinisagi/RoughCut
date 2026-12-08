![默认、展开入口、粗剪、AI 剪辑四态](assets/reference.png)

生成 Skill：imagegen

采用评审图的四态布局，图中的「分步剪辑」统一替换为「高级设置」。总入口按当前选区依次执行粗剪与 AI，已有阶段予以复用。AI 建议仍由用户采纳。仅切换面板不会触发分析。

| 默认 | 高级设置 |
| --- | --- |
| ![默认只展示选区和一键入口](assets/default.png) | ![高级设置显示粗剪与 AI 两个入口](assets/advanced.png) |
| ![粗剪的目标停顿、最短停顿和分析操作](assets/rough.png) | ![AI 的步骤、模型设置和启动操作](assets/ai.png) |


## 工具占用完整面板
首次展开高级设置只展示入口。点击其中任一工具后出现「快捷 / 粗剪 / AI 剪辑」，当前工具使用标签下方的整块空间。「快捷」恢复一键入口。同一检查器中切换工具不会重复启动分析。

![粗剪独占检查器](assets/rough.png)
![AI 剪辑独占检查器](assets/ai.png)


粗剪五项参数直接显示，单段及批量共用同一表单。![粗剪参数](assets/rough.png)

AI 剪辑以下为待评审稿。![待开始、预检与转录](assets/ai-start-design.png)
![校对、语义审查、完成与失败](assets/ai-results-design.png)

![双入口共用状态的设计示意图](assets/model-design.png)
![快捷入口连接中](assets/quick-pending.png)
![快捷入口已连接](assets/quick-connected.png)
![AI 剪辑入口已连接](assets/ai-connected.png)
![连接失败和未配置时跳过](assets/config-failed.png)
截图来源：本次恢复构建，隐藏 Electron 窗口，合成素材与模拟模型响应。
