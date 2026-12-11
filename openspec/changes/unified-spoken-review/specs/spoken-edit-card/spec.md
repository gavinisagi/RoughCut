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

### Requirement: Semantic selection before alignment
The joint reviewer SHALL first obtain explicit verbatim deletion anchors from one semantic review of corrected retained captions. Only selected locations SHALL undergo local forced alignment. Waveform checks SHALL decide recommendation or audition without a subsequent semantic model call.

#### Scenario: No semantic cut
- **WHEN** the reviewer returns no concrete deletion
- **THEN** the workflow performs zero forced alignments and displays no suggestions

#### Scenario: Same location
- **WHEN** multiple candidates describe overlapping parts of the same edit
- **THEN** the inspector shows one decision at that location

#### Scenario: Uncertain join
- **WHEN** a selected phrase cannot be grounded or a boundary touches retained speech
- **THEN** the location remains a single audition suggestion and an ungrounded range cannot be applied
