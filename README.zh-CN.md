# RoughCut · 粗剪

[English](README.md) · [Agent 剪辑](#cut-for-agents--让-agent-直接交付成片) · [桌面剪辑](#桌面剪辑) · [从源码运行](#从源码运行)

RoughCut 用于剪辑口播视频和语音录音。Agent 传入素材，一条命令就能拿到成片。需要逐段试听、校正字幕或编排多段素材时，可以使用桌面编辑器。

## Cut for agents · 让 Agent 直接交付成片

```sh
roughcut cut "input.mp4" -o "final.mp4" --result
```

这条命令会检测停顿，用原片底噪保留目标间隔，然后导出成片。想让每处剪过的停顿保留半秒，可加 `--target-gap 0.5`。只需音频时用 `--audio final.wav`，也可以一次同时导出视频和音频。

等待进程退出，将标准输出解析为一个 JSON 对象。成功时退出码为 0：用 `-o` 导出的文件从 `artifacts.output` 取，用 `--audio` 导出的文件从 `artifacts.audio` 取。以下是一次视频导出的返回示例。

```json
{
  "protocolVersion": 1,
  "ok": true,
  "artifacts": {
    "output": "/work/final.mp4",
    "audio": null,
    "report": "/work/final.mp4.report.json"
  },
  "durationSec": 2.315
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

## 桌面剪辑

从已构建的仓库运行 `npm run dev:desktop`。把录音或视频导入素材库，再按讲述顺序拖入主轨。需要调整某一句的位置时，可以拆分片段后调序；需要处理多段口播时，可以多选片段，一次发起粗剪或精剪。

![桌面编辑器中，两份素材排成四个主轨片段，右侧显示主轨字幕](openspec/changes/archive/2026-12-08-follow-track-captions-and-playback/assets/retained.jpg)

*图中播放头位于第三个片段。右侧字幕按成片的播放顺序排列，同一份素材也可以在主轨上多次使用。*

### 先剪停顿，听一遍接点

选择主轨片段，在检查器中打开**粗剪**。「目标停顿」决定剪完留多长的气口，「最短停顿」和「静音阈值」决定哪些停顿会被选中。分析后逐个试听接点，遇到刻意留白的地方就禁用该切点。确认粗剪后，可以沿收紧的时间线继续精剪。

<img src="docs/images/rough-cut-controls.png" alt="粗剪检查器中的目标停顿、最短停顿、静音阈值和段首段尾保留参数" width="400">

*图中将目标停顿设为 0.30 秒，最短停顿设为 0.45 秒。两项参数分别控制剪后节奏和检测范围。*

### 复核重说，校正字幕

对选中的片段发起转写，遇到重说建议，先听原声再决定是否采用。需要手动删一句时，可从转写文字或波形选区定位，微调两端再试听衔接。字幕检查器支持逐句校正，也可以把反复识别错的词一次替换。保存项目后，下次打开可沿用当前轨序和剪辑结果。

### 编排画面，导出成片或字幕

需要边讲边展示图片或视频时，将素材放入背景轨，为对应区间圈选人物圆窗并调整位置。连续播放主轨，检查跨片段的画面与字幕衔接。点击**导出成片**生成媒体；只需交付字幕时，在导出面板选择**仅字幕**，即可保存与成片时间对齐的 SRT。

<img src="docs/images/subtitle-export.png" alt="仅字幕导出面板，显示主轨有两条字幕，文件名为 project.srt" width="560">

*字幕导出覆盖整条主轨。保存前可以在面板中核对有效字幕条数和文件名。*

## 从源码运行

准备 Node.js 20 或更高版本，并确保 PATH 中有 FFmpeg 和 ffprobe。在仓库根目录执行：

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

上文的 `roughcut` 均可换成 `node packages/cli/bin/roughcut.js`。也可执行 `npm link -w @roughcut/cli` 安装短命令。转写需额外将 whisper.cpp 的 `whisper-cli` 放入 PATH，并通过 `ROUGHCUT_WHISPER_MODEL` 指向本地模型。仅做停顿粗剪时，媒体工具只需 FFmpeg 和 ffprobe。

[剪辑功能规格](openspec/specs/) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)
