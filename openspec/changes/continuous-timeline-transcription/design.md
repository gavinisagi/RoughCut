## Audio and timing
The desktop prepares rough cuts first, then builds an ordered span list. Each span records source path, source interval, stage time, composition time and playback rate. Bounded FFmpeg batches produce mono PCM at 16 kHz. Cumulative sample rounding maintains duration across joins. Whisper receives the concatenated WAV once. Alignment for individual semantic candidates remains local.
Word midpoints assign timed tokens to the owning span. A sentence spanning multiple cuts without usable word times is attached once to its largest overlap. Acoustic verification still gates removal. Existing transcripts remain in the project. The refreshed transcript is used for analysis and initializes captions on previously untranscribed clips.

| Previous review | Continuous transcription build |
|---|---|
| ![One-click result record before the change](assets/before.png) | ![Result record after continuous transcription](assets/after.png) |

截图来源：0.2.1 与 0.3.0 隔离合成工程，快捷页完成后查看结果。
