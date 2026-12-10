## ADDED Requirements

### Requirement: Explicit recording link
The editor SHALL let the user enable or disable synchronized cuts on selected screen recording blocks using their current alignment. Existing projects SHALL open with independent backgrounds unless a link was saved.

#### Scenario: Enable after aligning a recording
- **WHEN** a recording starts two seconds after the presenter and the user enables synchronized cuts
- **THEN** the current frames and two-second offset are preserved and the timeline indicates the linked recording.

### Requirement: Apply effective presenter cuts to linked recordings
The editor SHALL project committed rough-cut and AI removals onto linked recordings, closing the same elapsed time in the result. Unlinked blocks SHALL retain independent project timing.

#### Scenario: Remove a pause
- **WHEN** rough cut removes seconds 4 through 6 of aligned ten-second tracks
- **THEN** both tracks last eight seconds and at output second 4 both show their original second 6.

#### Scenario: Accept a semantic cut after rough cut
- **WHEN** an AI suggestion to remove another sentence is previewed, rejected or accepted
- **THEN** only an effective timeline edit changes the recording, and accepting individually or in bulk maps the same removed interval exactly once.

#### Scenario: Cross a background boundary
- **WHEN** a removal overlaps multiple linked blocks or spans an uncovered interval
- **THEN** each affected block keeps only its surviving frames, later linked frames follow the shortened presenter timeline, and uncovered time is never filled with invented frames.

### Requirement: Consistent project results
The editor SHALL preserve synchronized timing across undo, redo, save, reopen, preview and video export.

#### Scenario: Undo and export
- **WHEN** the user undoes and redoes a synchronized cut, saves the project, reopens and exports it
- **THEN** undo restores both tracks together and the reopened preview and export show the same corresponding recording frame on both sides of each cut.

#### Scenario: Disable synchronization
- **WHEN** the user disables synchronization after making edits
- **THEN** the recording retains its current cut and placement and subsequent presenter cuts leave it independently positioned.
