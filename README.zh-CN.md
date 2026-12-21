# RoughCut · 粗剪

[![CI](https://github.com/gavinisagi/RoughCut/actions/workflows/spec-visuals.yml/badge.svg)](https://github.com/gavinisagi/RoughCut/actions/workflows/spec-visuals.yml) [![规格维护：OpenSpec](https://img.shields.io/badge/%E8%A7%84%E6%A0%BC%E7%BB%B4%E6%8A%A4-OpenSpec-2563eb)](CONTRIBUTING.md#spec-driven-changes) [![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-417e38)](package.json) [![MIT 许可证](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-MIT-blue)](LICENSE)

[English](README.md) · [Agent 剪辑](#cut-for-agents--让-agent-直接交付成片) · [桌面剪辑](#桌面剪辑) · [从源码运行](#从源码运行)

RoughCut 用于剪辑口播视频和语音录音。Agent 传入素材，一条命令就能拿到成片。需要逐段试听、校正字幕或编排多段素材时，可以使用桌面编辑器。

## Cut for agents · 让 Agent 直接交付成片

**一键口播剪辑**

把下面的命令和素材交给 Agent：将引号内的视频路径换成实际路径，执行后读取 JSON，将 `artifacts.output` 指向的成片交给我。纯音频取 `artifacts.audio`，失败时告诉我 `error.message`。

```sh
npx --yes --allow-remote=root "https://github.com/gavinisagi/RoughCut/releases/download/v0.1.0/roughcut-0.1.0.tgz" auto-edit "/路径/口播视频.mp4"
```

需要 Node.js 20 或更高版本和带 npx 的 npm。首次运行时会从 GitHub Release 下载预构建的 v0.1.0 CLI。

命令会收紧停顿、转录粗剪后的音频，在原片旁另存成片。审查模型可用时，还会校对字幕并把语义剪辑建议写入报告，供确认后采纳。转录需要本地 Whisper 和模型，macOS 可直接使用 RoughCut.app 自带的工具。在已构建的源码目录中，可用 `node packages/cli/bin/roughcut.js` 代替 `roughcut`。

**智能推荐粗剪和 AI 一键采纳（本地构建版）**

在源码根目录运行 `npm ci` 后，用下列命令处理一条口播。可用 `node dist/roughcut.mjs capabilities` 确认 `auto-edit` 提供 `accept-all` 模式。上方 v0.1.0 发布包尚无此选项。

```sh
node dist/roughcut.mjs auto-edit "/路径/口播视频.mp4" --accept-all
```

需已登录的 Codex CLI。音视频留在本地，转录文本与时间信息会交给 Codex。命令按录音推荐参数并应用粗剪，一次请求完成校对和审查，再按保留内容的 Whisper 时间戳整理字幕。可定位的校对和整段删减建议都会采纳，包括原本需要试听的 `review`。跨段重说可能保留。

Agent 应读取标准输出中的单个 JSON。成功后从 `artifacts` 取成片 `output` 或音频 `audio`、独立 SRT `subtitles`、可编辑工程 `project` 和剪辑报告 `report`。每次在原片旁新建目录，保留原素材供工程引用。用 `summary` 查看推荐参数、处理数量及模型请求数。无法可靠推荐、整段删空或模型失败时退出码非零，报告 `error.message`。

**仅收紧停顿的示例**

```sh
roughcut cut "docs/examples/Studio-take.mp4" -o "final.mp4" --result
```

![原片和成片在同一时间刻度上的波形，棕色标记被删停顿](docs/images/zh-CN/studio-cut.png)

*两句口播，一处剪辑。RoughCut 从句间剪去 1.290 秒，5.379 秒原片导出为 4.124 秒 MP4。*

[试听原片](docs/examples/Studio-take.mp4) · [试听成片](docs/examples/Studio-cut.mp4)

将标准输出解析为一个 JSON 对象。退出码为 0 时，把 `artifacts.output` 指向的成片交给调用方。只需音频时用 `--audio final.wav`，路径在 `artifacts.audio`。

<details>
<summary>返回格式、失败处理与其他 CLI 命令</summary>

```json
{
  "protocolVersion": 1,
  "ok": true,
  "artifacts": {
    "output": "/work/final.mp4",
    "audio": null,
    "report": "/work/final.mp4.report.json"
  },
  "durationSec": 4.124
}
```

产物路径均为绝对路径。剪辑报告记录切点区间和时长；未请求的媒体字段为 null，无法测量成片时长时 `durationSec` 也为 null。`cut --result` 以非零状态退出时，读取 `error.code` 和 `error.message`。素材、计划和各输出文件应使用不同路径。

| Agent 要完成的操作 | 命令 |
|---|---|
| 发现可用命令及参数数组示例 | `roughcut capabilities` |
| 查看素材的音视频流和时长 | `roughcut probe input.mp4 --json` |
| 导出前检查候选切点 | `roughcut analyze input.mp4 -o plan.json --json` |
| 按修改后的计划导出 | `roughcut cut input.mp4 --plan plan.json -o final.mp4 --result` |
| 转写并标出可能的重说片段，供复核 | `roughcut transcribe input.mp4 --review -o reviewed.json --json` |

</details>

## 桌面剪辑

在 **AI 剪辑** 里选择 **一键采纳并整理**，可从转录开始，或接着已完成的分析处理。它会采纳校对和可定位的剪切，**包括标为待试听的建议**，再按剪后的字幕分组并补标点。已手动否决、恢复或无法定位的内容保留，双路对齐片段仍需单独试听。用「撤销本次采纳」同时还原剪辑和字幕。想逐项检查时仍可选「开始 AI 剪辑」。新模式不额外启动粗剪或章节分析。

一键口播剪辑会在校对后的字幕中定位重说词段，并收紧多余的词间停顿。在「AI 剪辑 → 审查」中可试听原句和试剪，查看保留原因。词界不确定、疑似漏听或切口有声时保留原音。撤销一次可同时恢复主轨、字幕和录屏。

顶栏可随时切换「简体中文」和「English」，下次启动沿用上次选择。

### 导入这段口播

在已构建的仓库中运行 `npm run dev:desktop`。点击素材库的**添加素材**，打开 `docs/examples/Studio-take.mp4`，再将素材卡片拖到主轨。点选片段即可在右侧检查器操作。如果有多条录制素材，先按讲述顺序排列，再试听接点。

![实机编辑器已导入 Studio-take.mp4，预览区显示主持人，下方主轨波形分为两段语音](docs/images/zh-CN/studio-workspace.jpg)

*这里打开的是上方 CLI 示例的原片。两段语音之间的平坦区域，对应前后对照图中标出的停顿。演示素材使用合成主持人静帧与语音合成旁白。*

### 先剪停顿，听一遍接点

选择主轨片段，在检查器中打开**粗剪**。「目标停顿」决定剪完留多长的气口，「最短停顿」和「静音阈值」决定哪些停顿会被选中。分析后逐个试听接点，遇到刻意留白的地方就禁用该切点。确认粗剪后，可以沿收紧的时间线继续精剪。

对尚未确认粗剪或转录的片段，点**推荐参数**，在本机分析人声和底噪，再点**试听切点**。手调字段优先，点**重置手调**可恢复推荐值。**手动分析**按当前参数重新检测，不使用人声保护。一键口播剪辑会对每个新片段分别估计，保留不确定区间和已确认的剪辑。

<img src="docs/images/zh-CN/rough-cut-controls.png" alt="粗剪检查器中的目标停顿、最短停顿、静音阈值和段首段尾保留参数" width="400">

*图中将目标停顿设为 0.30 秒，最短停顿设为 0.45 秒。两项参数分别控制剪后节奏和检测范围。*

### 复核重说，校正字幕

对选中的片段发起转写，遇到重说建议，先听原声再决定是否采用。需要手动删一句时，可从转写文字或波形选区定位，微调两端再试听衔接。字幕检查器支持逐句校正，也可以把反复识别错的词一次替换。保存项目后，下次打开可沿用当前轨序和剪辑结果。

**一键口播剪辑**在语义剪切之后、章节分析之前自动重组字幕，完成时显示处理方式与整理前后条数。模型按语义补标点，所有长度的字幕均可使用可靠的 Whisper 短语时间。要单独整理，在**字幕**面板清空查找，点击**自动整理**。查看标记的字幕，可直接改字或点击**合并到上一条**。点击**撤销整理**可退回原排版。整理将可用字幕文字、编号与时间信息交给当前审查模型，优先合并完整句，目标为 20–30 个中文等效字。断点只可选用已有段界或可靠词时。不会上传音视频或重新转写。模型不可用时会提示使用本地整理。保存重开后复用已确认的分组。

### 编排画面，导出成片或字幕

需要边讲边展示图片或视频时，将素材放入背景轨，为对应区间圈选人物圆窗并调整位置。连续播放主轨，检查跨片段的画面与字幕衔接。点击**导出成片**生成媒体；只需交付字幕时，在导出面板选择**仅字幕**，即可保存与成片时间对齐的 SRT。

<img src="docs/images/zh-CN/subtitle-export.png" alt="仅字幕导出面板，显示主轨有两条字幕，文件名为 project.srt" width="560">

*字幕导出覆盖整条主轨。保存前可以在面板中核对有效字幕条数和文件名。*

## 从源码运行

准备 Node.js 20 或更高版本，并确保 PATH 中有 FFmpeg 和 ffprobe。在仓库根目录执行：

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

上文的 `roughcut` 均可换成 `node packages/cli/bin/roughcut.js`。也可执行 `npm link -w @roughcut/cli` 安装短命令。转写需额外将 whisper.cpp 的 `whisper-cli` 放入 PATH，并通过 `ROUGHCUT_WHISPER_MODEL` 指向本地模型。仅做停顿粗剪时，媒体工具只需 FFmpeg 和 ffprobe。

## TODO

- [ ] 讨论「留停顿、说错就停一下重说」的一键初剪：如何收短思考停顿、选择保留哪一遍，以及保留静音录屏演示的时长。[产品讨论稿](docs/design/pause-and-retake.md)

[剪辑功能规格](openspec/specs/) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)
