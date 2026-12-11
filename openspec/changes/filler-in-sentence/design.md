Process at most ten seconds of retained project audio per recognition window. Convert local output offsets back through the clip speed and original-source maps. Compare lexical occurrences with precisely timed detections. Keep unresolved occurrences available even when recognition returns empty text. Isolated timing gaps with voice activity get a second short-window recognition pass. Audition-only windows may never be submitted to the edit transaction.

Without a reliable word clock, scan the retained audio for short voiced islands ending in quiet audio and re-recognize these separately. A contradictory local transcript is a listening hypothesis, not an editable boundary.

截图来源：合成工程的桌面隐藏窗口回归，字幕检查器中的口语词审查入口。
![口语词审查入口](assets/review.png)
