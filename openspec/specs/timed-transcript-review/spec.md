# timed-transcript-review Specification

## Purpose

TBD - created by archiving change preserve-whisper-timecodes. Update Purpose after archive.

## Requirements

### Requirement: Preserve source timestamps
RoughCut SHALL preserve each valid nonempty Whisper segment and its original time range independently of pause detection in desktop and CLI transcripts.

#### Scenario: Continuous speech with no detected pauses
- **WHEN** a ten-second clip has no detected pauses and Whisper returns three texts at offsets [400, 2400], [2400, 6150], [6400, 9700] milliseconds
- **THEN** the review shows three separate rows in time order; row two displays 00:02.400–00:06.150 and auditioning it plays that source interval with at most the existing short context padding
- **AND** the CLI plan retains the same three texts, IDs and source ranges in seconds

#### Scenario: Genuine single result or missing timing
- **WHEN** Whisper returns one valid segment
- **THEN** the UI shows that segment with its real start and end
- **WHEN** a text has missing, reversed, nonfinite or out-of-media bounds
- **THEN** its text remains readable with an unavailable-timing indication and precise audition and deletion are unavailable for that entry

### Requirement: Keep review and cut decisions aligned
RoughCut SHALL associate recommendations, playback and confirmed deletion with the same stable segment IDs and preserve independent pause edits.

#### Scenario: Review without editing
- **WHEN** the user transcribes and runs AI review on a plan with a disabled pause cut
- **THEN** the recommendation targets its timed row and existing cuts, enabled flags and output duration stay unchanged

#### Scenario: Apply a chosen recommendation
- **WHEN** the user confirms a deletion for the middle timed segment in the continuous-speech fixture
- **THEN** only that segment is targeted for deletion and no other speech or unverified inter-segment gap becomes a new cut
- **AND** saving and reloading preserves the selection and source times

#### Scenario: Existing plan
- **WHEN** a supported legacy plan contains only pause-aligned transcript rows
- **THEN** it opens with its existing timings and edits intact and does not invent finer timing
