## Workflow
Fresh clips confirm rough cuts. The quick action refreshes transcription from audio every run and repeats configured proofreading. Existing source ranges and editorial cuts retain their timeline. Manually edited or suppressed caption rows keep their source anchors. After transcription, accepted spelling fixes and valid adjacent boundary merges feed the review. The model reads retained captions in chronological order and names only concrete deletions. Both waveform edges must pass the acoustic checks before a deletion can be applied. One-click applies only verified cuts as one undoable transaction; all other suggestions remain on the timeline. Enable audio smoothing on successful completion.

![Joint review after automatic proofreading](assets/review-reference.png)

截图来源：本变更合成工程隐藏窗口回归实测。

Selected anchors are located using available transcript word times. The renderer validates word bounds, projects time to the edited timeline and checks waveform edges. Overlapping suggestions collapse before application. Missing alignment retains the original speech.
