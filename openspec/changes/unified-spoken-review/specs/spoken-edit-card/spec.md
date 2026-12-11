## ADDED Requirements

### Requirement: Ordered one-click spoken edit
The desktop one-click action SHALL preserve existing edits, confirm fresh rough cuts, adopt applicable spelling and boundary corrections, review retained sentences, then enable audio seam smoothing. The desktop one-click action SHALL automatically apply eligible semantic removals as one undoable edit.

#### Scenario: Correct before review
- **WHEN** a transcription contains a correctable word or mergeable boundary
- **THEN** the review input includes the adopted correction and merged text

#### Scenario: Revisit an edited project
- **WHEN** existing clips contain manual edits or confirmed stages
- **THEN** the quick action transcribes the audio again even with a saved transcript, runs configured proofreading again, then reviews retained speech and leaves those edits intact

#### Scenario: Judge a cut
- **WHEN** a complete sentence or abandoned start can be removed without semantic loss
- **THEN** waveform evidence determines the suggested boundaries and uncertain joins are retained

### Requirement: Semantic selection before alignment
The joint reviewer SHALL first obtain explicit complete-row deletion anchors from one semantic review of corrected retained captions. Only selected locations SHALL undergo a check against available transcript word times. Waveform checks SHALL decide recommendation or audition without a subsequent semantic model call.

#### Scenario: No semantic cut
- **WHEN** the reviewer returns no concrete deletion
- **THEN** the workflow performs zero candidate timing checks and displays no suggestions

#### Scenario: Same location
- **WHEN** multiple candidates describe overlapping parts of the same edit
- **THEN** the workflow evaluates that location once

#### Scenario: Uncertain join
- **WHEN** a selected phrase cannot be grounded or a boundary touches retained speech
- **THEN** the workflow keeps that location and completes without requiring a review decision

#### Scenario: Safe removals only
- **WHEN** unique aligned boundaries and both waveform edges pass
- **THEN** the action applies the safe cuts, updates linked recordings and captions, and reports the applied count without a confirmation step

#### Scenario: Inspect a completed run
- **WHEN** a one-click run completes
- **THEN** View Results shows the applied and retained phrases with their pre-edit times, reasons and original-audio audition, alongside the existing single-clip details or multi-clip navigation
- **AND** inspecting the record does not apply a cut a second time
