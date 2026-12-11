## ADDED Requirements

### Requirement: Transcribe the retained main timeline
The desktop one-click workflow SHALL transcribe one temporary audio composition of the selected main-track clips in project order after rough cutting. The composition SHALL respect enabled cuts, source trims, confirmed stages and speed changes. Background media SHALL be excluded.

#### Scenario: Revisit a saved edit
- **WHEN** an edited project already contains subtitles and cuts
- **THEN** the workflow uses the fresh transcript for proofreading and semantic review while retaining authored subtitles and storing edits in the existing project format

#### Scenario: Resolve source times
- **WHEN** recognition returns timestamps in composition time
- **THEN** review maps them back to the originating clip and local time, and automatic deletion requires one verified source interval

#### Scenario: Finish or fail
- **WHEN** recognition finishes or fails
- **THEN** temporary audio is removed and no composition file becomes a project dependency
