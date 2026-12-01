# Dual alignment review

## Purpose
Compare local Mandarin recognition paths and audition edits before committing them.

## Requirements

### Requirement: Shadow review
The desktop app SHALL run a local Paraformer timestamp pass on the same mono audio used by Whisper. Models, runtime and recordings live outside the repository. An unavailable second pass SHALL retain Whisper text and require listening.

#### Scenario: Conflicting alignment or a semantic drop proposal
- **WHEN** the models disagree on text or either boundary, or the reviewer flags a possible retake
- **THEN** the row is offered for audition and the proposal does not change current cuts
- **AND** bulk apply excludes dual-pass rows, including in an exported plan processed by the CLI

#### Scenario: Audition and confirm
- **WHEN** the editor selects a timed row
- **THEN** the editor can hear the source interval, preview its deletion against the current keep intervals, and manually confirm or undo it
