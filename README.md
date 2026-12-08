# RoughCut

[简体中文](README.zh-CN.md)

RoughCut edits talking-head video and spoken audio. An agent can pass it a recording and get back a finished cut in one command. The desktop editor adds a timeline for reviewing cuts, correcting captions and arranging multiple clips.

## Cut for agents

```sh
roughcut cut "input.mp4" -o "final.mp4" --result
```

This detects pauses, shortens them to the target gap using room tone from the recording, and exports the cut. Set `--target-gap 0.5` for a half-second gap. For a standalone audio file, use `--audio final.wav`; you can also request both outputs in one call.

Wait for the process to exit and parse stdout as one JSON document. On success (exit 0), return the file at `artifacts.output` for `-o`, or `artifacts.audio` for `--audio`. Example response:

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

Artifact paths are absolute. The report records cut intervals and timing. Unrequested media fields are null, as is `durationSec` if the duration could not be measured. On a nonzero exit from `cut --result`, read `error.code` and `error.message`. Use distinct paths for the source, plan and outputs.

| If the agent needs to… | Run |
|---|---|
| Discover commands and example argument arrays | `roughcut capabilities` |
| Inspect streams and source duration | `roughcut probe input.mp4 --json` |
| Inspect proposed cuts before exporting | `roughcut analyze input.mp4 -o plan.json --json` |
| Export an edited plan | `roughcut cut input.mp4 --plan plan.json -o final.mp4 --result` |
| Transcribe and flag possible retakes for review | `roughcut transcribe input.mp4 --review -o reviewed.json --json` |

## Run from source

Use Node.js 20 or newer and put FFmpeg and ffprobe on PATH. From the repository root:

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

Use `node packages/cli/bin/roughcut.js` wherever the examples say `roughcut`, or run `npm link -w @roughcut/cli` to install the short command. For transcription, provide whisper.cpp's `whisper-cli` on PATH and a local model via `ROUGHCUT_WHISPER_MODEL`. Pause cutting works with FFmpeg alone (including ffprobe).

## Desktop editing

Start the editor with `npm run dev:desktop` after building. A typical session goes from imported clips to a reviewed timeline and then to export.

- **Assemble the timeline.** Add multiple sources, split or reorder clips, and save the project to resume later. Select several clips to run rough or fine editing in a batch.
- **Review cuts by ear.** Adjust pause detection, audition a join, and keep or disable individual cuts. Select a range in the waveform or transcript to make a manual cut. Confirm the rough cut before continuing on the shortened timeline.
- **Edit speech and captions.** Transcribe locally, review suggested retakes, and correct captions individually or by text replacement. Export the final timeline's subtitles as an SRT file.
- **Compose and export.** Place the speaker over a still or video background, adjust framing by interval, preview the sequence and export the finished track.

[Editing specifications](openspec/specs/) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
