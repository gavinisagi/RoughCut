Store authored background blocks on the project clock. Intersect them with each main clip for preview and export, advancing the background offset by the intersection start. Convert old per-clip layouts once when opening. Save the canonical track plus compatible per-clip snapshots for older readers. Keep intervals beyond the shortened main track so extending it restores coverage.

截图来源：RoughCut Desktop 0.2.1 隔离构建，合成背景视频。对照图均定位于同一项目时间；移除第一个口播片段后，背景仍播放同一蓝色素材区间。导出亦按该时间抽帧核验。

| 删除主轨片段前 | 删除主轨片段后 |
| --- | --- |
| ![三段主轨上的蓝色背景画面](assets/before-removal.jpg) | ![删除第一段主轨后同一项目时刻仍显示蓝色背景](assets/after-removal.jpg) |
