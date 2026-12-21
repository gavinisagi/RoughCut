# RoughCut · 进度看板（STATUS）

> 状态：v0.1.0 已发布至 GitHub（2026-08-17，https://github.com/gavinisagi/RoughCut）；v0.2.0 开发中。
> Milestone v0.1.0 —— 可用的一键粗剪：GUI + CLI 全流程跑通并通过合成媒体验收。✅ 达成
> Milestone v0.2.0 —— 内容级粗剪：转录 + AI 审查重复/口误段 + 一键删段（D012/D013）。

## Done

- [x] D029 [Agent 智能粗剪与一键采纳](../openspec/changes/agent-smart-cut/design.md)。CLI 输出成片、SRT、工程和报告。

- [x] D028 [AI 剪辑一键采纳](../openspec/changes/accept-ai-edit/design.md)。校对、审查与最终字幕可一键应用。合并模型请求，复用已完成的分析。

- [x] D022 [自适应粗剪](../openspec/changes/adaptive-spoken-rough-cut/design.md)。桌面逐片段推荐五项参数，支持试听与手调，按试剪损失选择阈值并按阈值收紧停顿，已通过合成项目和本机录音的隔离界面回归。

- [x] D023 [减少重说和句内停顿的人工修剪](../openspec/changes/improve-spoken-semantic-editing/design.md)。已完成合成语音、真实模型及隐藏窗口验收，本轮验收完成。

- [x] D024 [按成片时间自动合并碎字幕](../openspec/changes/intelligent-caption-merging/design.md)。一键口播在章节分析前自动重组并补标点，显示前后条数，只使用已验证的 Whisper 时间戳。支持手动覆盖、撤销、保存重开与分组复用，已验证模型调用和本地回退。

- 一键口播剪辑完成后，「AI 剪辑 → 查看详情 → 审查」显示本次剪辑记录和空结果提示。

- 已剪工程可审查口语词切口、试听原句和试剪，在一次操作中同步裁切口播、录屏和字幕。

- 贯穿裁切支持在播放头同时分割主轨和背景视频，一步撤销或重做。

- 整轨导出共用重复录屏输入，按编码进度更新，并在桌面退出时终止后台媒体任务。

- 整轨导出支持时长、输出路径、CRF 和编码速度；字幕可在工程时间上增删改时，支持归并批量采纳和键盘确认删除轨道片段。

- 桌面支持导入、关闭和重开最近工程，按所选轨道片段分割并撤销、重做，背景视频可直接拖动两端裁剪。

- [x] 背景轨独立于主轨剪辑，保留旧工程背景位置（anchor-background-track）。

- [x] Agent 单素材一键口播剪辑（agent-one-click-spoken-edit）。

- [x] 桌面界面中英文即时切换与重启记忆（desktop-interface-language）。

- [x] Agent CLI 可发现命令、直接导出成片并读取产物位置（agent-cli-workflow，合成视频及音频实测）。

- [x] 主轨多选后一次发起粗剪或精剪，按片段审查结果（D015，batch-edit-track-clips）。

- [x] 选区画面编排：画布圈选人像、背景拖放圆窗、分段取景及同步导出。

- [x] 字幕编辑：单条校正、全文字面替换、实时预览、计划保存和 MP4 字幕轨。

- [x] 手动区间剪辑：波形与转写选区、试听接点、独立撤销、计划重载与同步导出。

- [x] [保留 Whisper 分段时间戳](../openspec/changes/preserve-whisper-timecodes/proposal.md)（桌面三段时间范围已验证）

- [x] [设置页测试 LLM 审查回包](../openspec/changes/test-llm-review-settings/proposal.md)（桌面合成回包验证通过）
- [x] [Codex CLI 调试 LLM 转写审查](../openspec/changes/add-codex-review-debug/proposal.md)（CLI 已实现并验证）
- [x] 口播画面编排：全屏与圆窗、图片与视频、逐帧定格、合成预览与导出。

- [x] 四文档初始化（CLAUDE / PRD / DESIGN / STATUS）`v0.1.0`
- [x] Stitch UI 设计稿（docs/design/main-screen.png，Obsidian Edit 设计系统）`v0.1.0`
- [x] core 引擎：ffprobe 探测 / PCM RMS 分析 / 停顿检测 / CutPlan / filter_complex_script 导出 `v0.1.0`
- [x] core 单测 21 项全绿（检测边界、pad 压缩、首尾静音、禁用重算、滤镜图生成）`v0.1.0`
- [x] CLI：probe / analyze / cut（--plan / --audio / --dry-run / --json，负数阈值两种写法）`v0.1.0`
- [x] CLI e2e 7 项全绿：合成已知停顿素材 → 检测位置 ±0.1s、导出时长符合预期 `v0.1.0`
- [x] Electron GUI：导入（含拖拽）、参数实时重算、波形 Canvas（缩放/平移/点击定位）、切点 chips、逐切点试听、全片紧凑预览（Web Audio 无缝调度 + 画面跟随）、切点禁用、导出（进度/报告/WAV）、HEVC 代理 `v0.1.0`
- [x] GUI 冒烟：--smoke 自动导入→分析→截图（docs/design/screenshot-app.png），统计与切点位置验证正确 `v0.1.0`
- [x] 开源材料：README（EN/中文）、LICENSE(MIT)、CONTRIBUTING、.gitignore、git 初始化 `v0.1.0`
- [x] 真实素材首测（Pocket 4K HEVC 2:22）：40 处停顿全部检出、统计正常；暴露视频预览不实时问题 → 已修复（D009：HEVC 硬解直播原片 + 短 GOP 代理 + 代理进度显示）`v0.1.0`
- [x] 视频冻结根因修复（D011）：rcmedia 协议实现 HTTP Range/206（此前所有 seek 回落 0 帧）；播放降级到 480p 短 GOP 代理；`--smoke-play` 连拍回归验证 8 帧烧录时间码连续递增、两处切点跳跃精确落点 `v0.1.0`
- [x] 剪映式即时画面反馈（D010）：120p 缩略图保底层（seek 零延迟画面变动）+ 波形上方 filmstrip 胶片条 + smoke 验证 `v0.1.0`

- [x] 播放实时性用户实测通过（"丝滑了"）；GitHub 首推完成（gavinisagi/RoughCut，双语 README + 徽章 + 截图）`v0.1.0`

- [x] CutPlan v2 契约落地：kind/segmentIds/transcript/dropped + v1 迁移 + normalizePlan 段删除重算 + 保留量只取底噪的 clamp（D012）`v0.2.0`
- [x] 转录：whisper-cli runner（ROUGHCUT_WHISPER/MODEL 探测、进度解析、缺失时清晰指引）+ 16k WAV + 重叠对齐（D013）`v0.2.0`
- [x] 审查：OpenAI-compatible LLM 客户端（main 进程跑，绕渲染端 CSP）+ 相邻段 bigram 相似度规则兜底（D013）`v0.2.0`
- [x] CLI：transcribe / review 子命令 + cut --apply-review + LLM env/flag 配置 `v0.2.0`
- [x] GUI：⚙ 设置面板（whisper/LLM，localStorage）、右侧"内容审查"tab（转录进度/段落列表/verdict 徽章/逐段试听/勾选删除/一键应用推荐）、波形琥珀色段删除区、转录后节奏参数仍实时可调 `v0.2.0`
- [x] 测试全绿：core 45 单测（合并/首尾/连续段/clamp/enabled 继承/相似度/对齐/LLM mock）+ CLI e2e 9（含 mock transcript 段删除与 --apply-review 时长验证）+ GUI 冒烟 `v0.2.0`

- [x] 审查面板按 Stitch 设计稿重构（D014，用户反馈驱动）：紧凑 34px 单行列表、过滤器、琥珀/青色状态标、空段折叠、列表跟随播放、chips 无滚动条；`--smoke-review` 回归模式；真实素材（40 段）与 demo 素材均验证 `v0.2.0`

- [x] 纯音频素材端到端支持：音频输入按扩展名导出真实音频文件（wav/flac/m4a/mp3），GUI 切换为「导出音频」+ 音频格式选择、隐藏视频编码选项与画面轨，CLI 同源；e2e 覆盖 `cut in.wav -o out.wav` `v0.2.0`

- [x] whisper 环境落地（用户授权代办）：whisper.cpp v1.9.2 BLAS 版 + ggml-large-v3-turbo 装至 `~/tools/whisper`，用户级环境变量 ROUGHCUT_WHISPER / ROUGHCUT_WHISPER_MODEL 已设 `v0.2.0`
- [x] 全链路真语音验证：scripts/make-demo.mjs（演播室风格画面 + Windows TTS 含重说语音）→ transcribe --review 中文识别准确、重说段被规则审查标 DROP（相似度 70%）→ cut --apply-review 输出 18.8s→9.1s 与预期一致；README 截图换新画面 `v0.2.0`

- [x] D017 根据成片字幕生成发布章节（subtitle-chapter-analysis），已完成隔离 App 验收。

- [x] D018 手动合并相邻字幕（merge-subtitle-into-previous），已完成隔离 App 验收。

- [x] D020 背景预览与导出逐帧一致（background-preview-export-parity），已完成隔离 App 验收。

- [x] D021 消除导出接缝的图层闪烁（export-overlay-seam-continuity），已完成隔离 App 验收。

## In Progress

（无）


## Backlog


- [x] D016 单主轨编辑、素材库和粗精剪检查器改版（redesign-edit-workspace），已完成隔离 App 验收。



- [ ] v0.2 真实素材验证：用户拿真口播跑转录审查流，回填识别质量与 LLM（DeepSeek 等）审查效果 `v0.2.0`
- [ ] 真实素材听感回归：紧凑预览逐切点过一遍，确认默认参数（-38dB / 0.45s）在真实底噪下无误切漏切 `v0.1.0`
- [ ] NVENC/QSV 硬编导出选项
- [ ] 批量队列处理（CLI glob + GUI 多文件）
- [ ] 导出剪映草稿工程（可行性调研：draft_content.json 逆向）
- [ ] Windows 安装包分发（electron-builder + NSIS）
- [ ] macOS/Linux GUI 验证
- [ ] 波形视图键盘快捷键增强（JKL、逗号句号微移）
- [ ] 切点手动微调（拖拽切点边界）
- [ ] 波形渲染性能：超长素材（>30min）分块聚合缓存

## 多素材主轨剪辑

已实现素材库、多片段主轨、独立剪辑、整轨预览与导出、旧计划迁移及缺失素材重定位。已用含无音轨素材和重复片段的合成工程验证。

- Confirmed rough-cut stages persist their source mapping and expose compact playback, editing and stage recovery in the silence panel.

已实现（confirm-roughcut-stage）：确认与回滚仅保存 JSON，复用原片会话；隔离桌面测试覆盖旧缓存缺失、两阶段合成、原片完整性及媒体进程调用次数。

- [x] D016 后续补丁 align-editor-components：全窗逐组件还原与操作验收，隔离验收版已构建，实机对照已归档。

- [x] 长素材主轨渐进显示、源会话与解码缓冲复用（reuse-source-media），已通过五分钟样片及独立桌面回归。

精剪深度、字幕入口、模型设置、画面编排和粗剪预览已接入桌面实测。

主轨字幕、连续播放与断句归并已完成合成素材验收。真实口播的 Codex 断句质量待试用。

- 桌面局部变速（range-speed）：主轨和背景视频各自支持 0.25× 至 4× 的六档区间倍率，时间线标记可直接重开修改。

- 桌面一键口播剪辑联合审查进入独立分支验收。
- 中文口播审查试用版支持可选的本机 Qwen3 字级对齐。

- 桌面联合审查改为先语义选词、再局部对齐，进入隔离试用。

一键口播剪辑自动应用唯一定位且双侧切口通过检查的候选。完成时显示实际剪除数量，可整批撤销。
Desktop 0.3.0 transcribes the retained main-track audio continuously for one-click review. Existing project JSON and export cut lists remain compatible.

桌面试用分支已撤回本机 Qwen 强制对齐接入，语义候选回到工程转录词时定位。停顿与重说的取舍列入 README TODO 讨论。
