## ADDED Requirements

### Requirement: Explicit smart editing
The CLI SHALL advertise an opt-in auto-edit --accept-all workflow and leave ordinary auto-edit suggestions pending.

#### Scenario: An agent finishes a recording
- **WHEN** an agent requests auto-edit with --accept-all on a recording with reliable pause evidence
- **THEN** the CLI uses the local desktop recommendation, transcribes retained audio, combines proofreading and review, applies eligible suggestions including audition candidates and organizes the final captions with Whisper timestamps
- **AND** one versioned success result includes counts and absolute paths to fresh media, SRT, editable RoughCut project and report beside the untouched input

#### Scenario: Unavailable recommendation or failed AI
- **WHEN** the command lacks reliable pause evidence, fails required model validation or would delete all speech
- **THEN** it exits nonzero with one JSON error without reporting a completed edit or replacing earlier results
