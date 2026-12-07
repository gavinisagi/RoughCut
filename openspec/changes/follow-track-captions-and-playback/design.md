# 主轨字幕和连续播放
截图来源：隐藏 Electron 窗口与合成有声视频。
![删除中段后按主轨投影字幕](assets/track.svg)

CutPlan v8 在 transcript 存储可选的断句建议及部分可见字幕的局部编辑。v1–v7 通过既有读入路径升级。字幕修改不重写识别词时间；无可靠时间的部分移动需要人工试听定位。编排预览和 Web Audio 的自然结束事件共同走主轨续播入口。未测实际显示器刷新和不同解码器下的接缝帧间隔。
![删除片段后的主轨字幕列表](assets/retained.jpg)

## 验证包的品牌与保存菜单
同一测试包沿用蓝色剪刀顶栏、favicon 和 macOS 图标。打包时在签名前对暂存的应用包运行 `scripts/apply-macos-icon.sh <staged-app>`。保存按钮右侧展开阶段列表，当前阶段带对勾，可以点选历史阶段恢复。
![整合包顶栏与实际阶段历史](assets/stage-history.jpg)
