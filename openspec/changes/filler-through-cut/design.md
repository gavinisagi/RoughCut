Use the saved project clock as the immutable review baseline. Match longest literal candidates to timed tokens. Use contextual semantic verdicts separate from acoustic checks. Require quiet boundaries and no source discontinuity for recommendations. Render local before/after listening windows. Apply accepted edits in descending time order, retaining background source offsets and subtitle anchors.

The first release checks fully timed token groups and 0.22–2 s retained gaps between cues. Peak checks use three consecutive 10 ms frames at each word boundary, with a normalized peak limit of 0.025 and at least 30 ms of word spacing on each side. Gaps and discontinuities always require audition. An uncertain or failed gap transcription keeps the interval available for manual review. The configured review model can suggest keeping a discourse marker even when the user may prefer a tighter delivery. Kept candidates remain inspectable and cannot enter batch acceptance.

截图来源：隐藏桌面测试窗口，合成剪辑工程的字幕检查器。
![口语词检查与批量采纳入口](assets/filler-review.png)
