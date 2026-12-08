# RoughCut · 粗剪

[English](README.md)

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

## 从源码运行

准备 Node.js 20 或更高版本，并确保 PATH 中有 FFmpeg 和 ffprobe。在仓库根目录执行：

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

上文的 `roughcut` 均可换成 `node packages/cli/bin/roughcut.js`。也可执行 `npm link -w @roughcut/cli` 安装短命令。转写需额外将 whisper.cpp 的 `whisper-cli` 放入 PATH，并通过 `ROUGHCUT_WHISPER_MODEL` 指向本地模型。仅做停顿粗剪时，媒体工具只需 FFmpeg 和 ffprobe。

## 桌面剪辑

构建后运行 `npm run dev:desktop` 启动编辑器。从素材导入到成片导出，可以在同一条时间线上完成以下操作。

- **编排主轨。** 导入多份素材，拆分、调序并保存工程，下次打开即可续剪。选中多个片段可批量执行粗剪或精剪。
- **试听与修剪。** 调整停顿参数、试听接点，逐个保留或禁用切点；也可通过波形或转写文字选区手动剪辑。确认粗剪后，在收紧的时间线上继续精剪。
- **审查口播与字幕。** 本地转写后复核重说建议，逐条校正字幕或全文替换。可按最终主轨顺序和时间单独导出 SRT 字幕。
- **编排画面与导出。** 将人物圆窗叠加到图片或视频背景上，按区间调整取景，预览整轨并导出成片。

[剪辑功能规格](openspec/specs/) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)
