# subtitle-only-export Specification

## Purpose

Export the edited timeline’s final captions as a standalone UTF-8 SubRip file for use independently of rendered media.

## Requirements

### Requirement: Export final timeline subtitles independently
The desktop export entry SHALL offer subtitle-only output for single-clip and multi-clip timelines and save one UTF-8 SubRip file without creating video, audio or a report, encoding media or invoking transcription.

#### Scenario: Save the edited timeline
- **WHEN** the user chooses subtitle-only export and confirms a destination
- **THEN** the file contains consecutively numbered nonblank cues from the entire current main track, in output order with final text and millisecond output timestamps, regardless of clip selection or preview subtitle visibility.

#### Scenario: Respect edits and partial coverage
- **WHEN** retained clips have been split, reordered, repeated or trimmed and some spans have no subtitles
- **THEN** exported cues reflect only surviving spans and applied corrections including manual caption edits, and subsequent cue offsets include the output duration of each preceding clip even when it contributes no cues.

#### Scenario: No available subtitles
- **WHEN** the final timeline contains zero nonblank cues
- **THEN** the panel explains the empty state and disables subtitle export.

#### Scenario: Cancel or retry
- **WHEN** the user cancels saving or a write fails
- **THEN** no partial subtitle or companion media file is produced, and a write failure shows an actionable error and allows retry.
