## ADDED Requirements

### Requirement: Ordered one-click spoken edit
The desktop one-click action SHALL preserve existing edits, confirm fresh rough cuts, adopt applicable spelling and boundary corrections, review retained sentences and fillers together, then enable audio seam smoothing. Semantic removals require user acceptance.

#### Scenario: Correct before review
- **WHEN** a transcription contains a correctable word or mergeable boundary
- **THEN** the review input includes the adopted correction and merged text

#### Scenario: Revisit an edited project
- **WHEN** existing clips contain manual edits or confirmed stages
- **THEN** review uses retained speech and leaves those edits intact

#### Scenario: Judge a cut
- **WHEN** a sentence or word can be removed without semantic loss
- **THEN** waveform evidence determines the suggested boundaries and uncertain joins require audition
