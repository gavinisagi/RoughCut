## ADDED Requirements

### Requirement: Adopt eligible caption boundaries together
The proofreading bulk action and the completion summary SHALL include pending boundary merges for the active clip alongside eligible text corrections.
#### Scenario: Only boundary suggestions remain
- **WHEN** the user invokes bulk adoption with several resolvable pending boundaries and no pending text fixes
- **THEN** all eligible boundaries are applied once in transcript order, with updated cue text and timing, and a single undo restores the prior batch state.
#### Scenario: Mixed eligibility
- **WHEN** a boundary needs manual timing or conflicts with another edit
- **THEN** the bulk action applies eligible suggestions, identifies each unresolved item for manual review and shows the remaining count instead of reporting all adopted.
#### Scenario: Repeat or reopen
- **WHEN** the project is reopened or bulk adoption is invoked again
- **THEN** accepted prefixes appear once, and previously accepted suggestions are excluded from the pending count.

### Requirement: Delete a single displayed subtitle
The editor SHALL let the user delete one cue from a clip instance and persist that choice across project save and reopen.
#### Scenario: Delete one occurrence
- **WHEN** a user deletes a cue from its subtitle row
- **THEN** that row and its displayed subtitle disappear, neighboring cues retain their text and timing, and audio, picture, and program duration remain intact, including in other instances of the same source.
#### Scenario: Deliver edited captions
- **WHEN** the user previews, exports burned-in captions or exports SRT after deleting a cue
- **THEN** each output omits that occurrence, even after reopening the project. Deleting the final cue follows the existing empty-subtitle export behavior.
#### Scenario: Undo a cue deletion
- **WHEN** the user undoes or redoes deletion
- **THEN** the same cue with its edited text and boundaries is restored or removed in every subtitle output.

### Requirement: Author subtitles independently of speech recognition
The desktop subtitle workspace SHALL support adding, editing, retiming and deleting text on the final project clock, including newly authored notes with no transcript.
#### Scenario: Write a note
- **WHEN** an editor adds text with valid start and end times inside the project
- **THEN** the note appears at those times in preview, SRT and burned-in output, including across clip boundaries.
#### Scenario: Adjust a partial cue
- **WHEN** a cue intersects a cut or lacks word alignment
- **THEN** the editor can change its text and times or remove it directly without an audition requirement.
