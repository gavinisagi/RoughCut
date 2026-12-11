## Workflow
Fresh clips confirm rough cuts. Existing source ranges, transcripts, disabled cuts and manual edits retain their timeline. After transcription, accepted spelling fixes and valid adjacent boundary merges feed the review. The model reads retained captions in chronological order and names only concrete deletions. Acoustic evidence determines whether to recommend or request audition. The user applies cuts explicitly. Enable audio smoothing on successful completion.

![Joint review after automatic proofreading](assets/review-reference.png)

截图来源：本变更合成工程隐藏窗口回归实测。

Local Whisper and Qwen run on windows around selected anchors. The renderer validates word bounds, projects time to the edited timeline and checks waveform edges. Overlapping suggestions collapse before display. Missing alignment leaves an audition-only location.
