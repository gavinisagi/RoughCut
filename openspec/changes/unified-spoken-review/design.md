## Workflow
Fresh clips confirm rough cuts. Existing source ranges, transcripts, disabled cuts and manual edits retain their timeline. After transcription, accepted spelling fixes and valid adjacent boundary merges feed the review. The model judges sentences and locally identified word candidates in one chronological request. Acoustic evidence determines whether to recommend or request audition. The user applies cuts explicitly. Enable audio smoothing on successful completion.

![Joint review after automatic proofreading](assets/review-reference.png)

截图来源：本变更合成工程隐藏窗口回归实测。

Short retained audio windows feed Whisper first. An optional offline Qwen3-ForcedAligner worker receives that exact waveform and recognized transcript. Its character times are validated, mapped to retained source ranges and supplied to the semantic reviewer relative to each candidate sentence. The worker unloads after idle time. Whisper timing remains available when the model cannot align.
