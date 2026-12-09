## ADDED Requirements

### Requirement: Keep dense seam markers within the main track
With smoothing enabled, the timeline SHALL display compact seam indicators inside the clip header without full-height lines obscuring thumbnails or waveform.
#### Scenario: Dense joins and final frame
- **WHEN** adjacent retained spans are narrower than a label or touch the right edge at fit zoom
- **THEN** labels fit their intervals or collapse, markers stay within the main track duration, and no label or marker protrudes beyond its end.
#### Scenario: Inspect crowded markers
- **WHEN** multiple joins share a few pixels
- **THEN** every discontinuity remains individually accessible for audition, including after zooming, while a continuous split creates no false seam. Marker layout has no effect on audio, cuts or export timing.
