# RoughCut

[简体中文](README.zh-CN.md) · [Cut for agents](#cut-for-agents) · [Desktop editing](#desktop-editing) · [Run from source](#run-from-source)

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

## Desktop editing

Launch the editor from a built checkout with `npm run dev:desktop`. Import your recordings into the library, then drag the takes you want onto the main track in speaking order. Split a clip to move part of a take, or select several clips to run the same editing pass on all of them.

![Desktop editor showing two source recordings, a caption list and four timeline clips](openspec/changes/archive/2026-12-08-follow-track-captions-and-playback/assets/retained.jpg)

*In this two-source project, the playhead is in the third clip. The inspector lists captions in the order they appear in the finished timeline.*

### Tighten the pauses

Select a clip and open **粗剪** (rough cut) in the inspector. The target gap controls how long a shortened pause sounds. The minimum pause and silence threshold control which gaps are candidates. Analyze, audition the joins, then disable any cut that removes a deliberate beat. Confirm the rough cut to continue editing on the shortened timeline.

<img src="docs/images/rough-cut-controls.png" alt="Rough-cut inspector with target gap, minimum pause, silence threshold and speech padding controls" width="400">

*The example targets a 0.30-second gap and considers pauses of at least 0.45 seconds.*

### Review speech and captions

Run transcription on the selected clips. Audition suggested retakes against the recording before accepting them. For a precise manual cut, select the words or drag a waveform range, adjust its edges and listen across the join. In the captions inspector you can correct one line or replace a recurring term throughout the captions. Save the project to resume with the same track order and edits.

### Compose and deliver

To show a slide or illustration behind the speaker, add an image or video on the background lane and frame the speaker in a circular inset for that interval. Play across clip boundaries to check the composition and caption timing. Choose **导出成片** to render the sequence, or **仅字幕** to save an SRT timed to the edited track.

<img src="docs/images/subtitle-export.png" alt="Export dialog with subtitles only selected, two timeline captions and project.srt as the filename" width="560">

*The SRT covers the whole track. The dialog shows the final caption count before saving.*

## Run from source

Use Node.js 20 or newer and put FFmpeg and ffprobe on PATH. From the repository root:

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

Use `node packages/cli/bin/roughcut.js` wherever the examples say `roughcut`, or run `npm link -w @roughcut/cli` to install the short command. For transcription, provide whisper.cpp's `whisper-cli` on PATH and a local model via `ROUGHCUT_WHISPER_MODEL`. Pause cutting works with FFmpeg alone (including ffprobe).

[Editing specifications](openspec/specs/) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
