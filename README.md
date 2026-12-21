# RoughCut

[![CI](https://github.com/gavinisagi/RoughCut/actions/workflows/spec-visuals.yml/badge.svg)](https://github.com/gavinisagi/RoughCut/actions/workflows/spec-visuals.yml) [![Workflow: OpenSpec](https://img.shields.io/badge/workflow-OpenSpec-2563eb)](CONTRIBUTING.md#spec-driven-changes) [![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-417e38)](package.json) [![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[简体中文](README.zh-CN.md) · [Cut for agents](#cut-for-agents) · [Desktop editing](#desktop-editing) · [Run from source](#run-from-source)

RoughCut edits talking-head video and spoken audio. An agent can pass it a recording and get back a finished cut in one command. The desktop editor adds a timeline for reviewing cuts, correcting captions and arranging multiple clips.

## Cut for agents

**One-click spoken edit**

Give your agent this command and your recording. Replace the quoted video path, run the command, and deliver the file at `artifacts.output` in the JSON response. For audio, use `artifacts.audio`. On failure, report `error.message`.

```sh
npx --yes --allow-remote=root "https://github.com/gavinisagi/RoughCut/releases/download/v0.1.0/roughcut-0.1.0.tgz" auto-edit "/path/to/video.mp4"
```

Requires Node.js 20+ and npm with npx. The first run downloads the prebuilt CLI from the v0.1.0 GitHub Release.

The command tightens pauses, transcribes the edited audio and saves a new export beside the source. When a review model is available, it also proofreads captions and records semantic edit suggestions in the report for approval. Local Whisper and its model are required. On macOS the command can use the tools bundled in RoughCut.app. From a built checkout, use `node packages/cli/bin/roughcut.js` in place of `roughcut`.

**Recommended pauses and automatic AI adoption (local build)**

Run `npm ci` in this checkout, then use the command below for one recording. Check for the `accept-all` mode under `auto-edit` in `node dist/roughcut.mjs capabilities`. The v0.1.0 release above predates this option.

```sh
node dist/roughcut.mjs auto-edit "/path/to/video.mp4" --accept-all
```

Requires a signed-in Codex CLI. Media stays local. Transcript text and timing go to Codex. The command applies adaptive pauses, combines proofreading and review in one request, then groups surviving captions at Whisper timestamps. It accepts eligible corrections and whole-segment cuts including `review` candidates. Retakes spanning partial segments may remain.

Read one JSON document from stdout. On success, use `artifacts.output` or `artifacts.audio`, plus `artifacts.subtitles` (sidecar SRT), `artifacts.project` (editable RoughCut project) and `artifacts.report`. Each run creates a fresh directory beside the input. Keep the original media available for the project. Read the recommended parameters, edit counts and model requests from `summary`. Unreliable pause detection, removing all speech or a required AI failure returns a nonzero exit code and `error.message`.

**Pause-only example**

```sh
roughcut cut "docs/examples/Studio-take.mp4" -o "final.mp4" --result
```

![Source and export waveforms on a shared time scale](docs/images/en/studio-cut.png)

*Two spoken lines, one cut. RoughCut removed 1.290 s between the lines. The 5.379 s source exported to a 4.124 s MP4.*

[Original take](docs/examples/Studio-take.mp4) · [Finished cut](docs/examples/Studio-cut.mp4)

Parse stdout as one JSON document. On exit 0, return the file at `artifacts.output`. For audio alone, use `--audio final.wav` and read `artifacts.audio`.

<details>
<summary>Result format, errors and other CLI commands</summary>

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

Artifact paths are absolute. The report records cut intervals and timing. Unrequested media fields are null, as is `durationSec` if the duration could not be measured. On a nonzero exit from `cut --result`, read `error.code` and `error.message`. Use distinct paths for the source, plan and outputs.

| If the agent needs to… | Run |
|---|---|
| Discover commands and example argument arrays | `roughcut capabilities` |
| Inspect streams and source duration | `roughcut probe input.mp4 --json` |
| Inspect proposed cuts before exporting | `roughcut analyze input.mp4 -o plan.json --json` |
| Export an edited plan | `roughcut cut input.mp4 --plan plan.json -o final.mp4 --result` |
| Transcribe and flag possible retakes for review | `roughcut transcribe input.mp4 --review -o reviewed.json --json` |

</details>

## Desktop editing

In **AI Editing**, choose **Accept all and group captions** to start with transcription or reuse completed analysis. It accepts corrections and actionable cuts, **including those marked for listening**, then regroups and punctuates the remaining captions. Manually rejected or restored edits and unlocatable cuts stay untouched. Dual-alignment candidates still require individual review. Undo restores the cuts and captions together. The original review workflow remains available. This action skips rough cutting and chapter analysis.

One-click spoken editing can remove a false start within a caption or shorten an unnecessary gap between words. Open **AI Editing → Review** to compare the original audio with the proposed cut and see why uncertain passages were kept. The review uses corrected text and existing word timing. Undo restores the main track, captions and screen recording together.

Use the language selector in the top bar to switch between English and Simplified Chinese. RoughCut remembers your choice.

### Import the take

Run `npm run dev:desktop` from a built checkout. Choose **Add media** in the library, open `docs/examples/Studio-take.mp4`, then drag its card onto the main track. Select the clip to inspect it. For several takes, arrange them in speaking order before reviewing the joins.

![RoughCut showing Studio-take.mp4 in the library, the presenter in the preview and two phrases on the waveform](docs/images/en/studio-workspace.jpg)

*The editor shows the same take as the CLI example. The flat stretch between phrases is the pause highlighted above. The clip uses a generated presenter still and synthesized narration.*

### Tighten the pauses

Select a clip and open **Rough cut** in the inspector. The target gap controls how long a shortened pause sounds. The minimum pause and silence threshold control which gaps are candidates. Analyze, audition the joins, then disable any cut that removes a deliberate beat. Confirm the rough cut to continue editing on the shortened timeline.

For a fresh clip, choose **Suggest settings** to measure speech and background noise locally. Audition a cut before confirming. Adjustments to individual fields take priority until you reset them. **Manual analysis** uses the displayed settings without speech protection. One-click spoken editing estimates each fresh clip separately and leaves uncertain intervals alone. Already confirmed cuts remain intact.

<img src="docs/images/en/rough-cut-controls.png" alt="Rough-cut inspector with target gap, minimum pause, silence threshold and speech padding controls" width="400">

*The example targets a 0.30-second gap and considers pauses of at least 0.45 seconds.*

### Review speech and captions

Run transcription on the selected clips. Audition suggested retakes against the recording before accepting them. For a precise manual cut, select the words or drag a waveform range, adjust its edges and listen across the join. In the captions inspector you can correct one line or replace a recurring term throughout the captions. Save the project to resume with the same track order and edits.

One-click speech editing regroups captions after speech cuts and before chapter analysis. The result shows the method and the caption count before and after grouping. The model adds punctuation and can use verified Whisper phrase boundaries even in short lines. To run it separately, clear the search field in **Captions** and choose **Auto-group**. Review flagged lines, edit the text or use **Merge into previous**. Choose **Undo grouping** to restore the previous layout. Auto-group sends eligible caption text, IDs and timing information to the configured review model. It favors complete thoughts, aiming for 20–30 Chinese character equivalents. Breaks must follow existing segments or reliable word timestamps. No audio or video is sent and no transcription is repeated. The panel indicates local fallback when the model is unavailable. Saved projects reuse the grouping.

### Compose and deliver

To show a slide or illustration behind the speaker, add an image or video on the background lane and frame the speaker in a circular inset for that interval. Play across clip boundaries to check the composition and caption timing. Choose **Export video** to render the sequence, or **Subtitles only** to save an SRT timed to the edited track.

<img src="docs/images/en/subtitle-export.png" alt="Export dialog with subtitles only selected, two timeline captions and project.srt as the filename" width="560">

*The SRT covers the whole track. The dialog shows the final caption count before saving.*

## Run from source

Use Node.js 20 or newer and put FFmpeg and ffprobe on PATH. From the repository root:

```sh
npm ci
npm run build
node packages/cli/bin/roughcut.js capabilities
```

Use `node packages/cli/bin/roughcut.js` wherever the examples say `roughcut`, or run `npm link -w @roughcut/cli` to install the short command. For transcription, provide whisper.cpp's `whisper-cli` on PATH and a local model via `ROUGHCUT_WHISPER_MODEL`. Pause cutting works with FFmpeg alone (including ffprobe).

## TODO

- [ ] Explore a recording-first rough cut: pause to think, then restart a complete phrase after a mistake. Evaluate pause shortening, which take to keep, and when a silent screen demonstration needs time. [Product discussion (Chinese)](docs/design/pause-and-retake.md)

[Editing specifications](openspec/specs/) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
