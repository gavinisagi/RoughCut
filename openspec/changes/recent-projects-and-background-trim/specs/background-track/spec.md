## ADDED Requirements

### Requirement: Discoverable background video trim handles
The desktop timeline SHALL show draggable start and end trim handles on a selected background video instance.
#### Scenario: Trim the beginning
- **WHEN** the user drags the left handle inward
- **THEN** the interval start and source in-point advance equally, its end stays fixed, and other clips retain their timing.
#### Scenario: Trim the end
- **WHEN** the user drags the right handle inward
- **THEN** the interval ends at the new position with its start and source in-point preserved.
#### Scenario: Verify and restore a trim
- **WHEN** the user releases the handle
- **THEN** the editor commits one undoable edit within valid clip bounds, and preview, reopened project and export use the same interval and source frames.

### Requirement: Split and reverse timeline edits
The split command SHALL target the active track and record each successful split as one reversible project edit.
#### Scenario: Background spans a main-track seam
- **WHEN** the playhead is inside the selected background at a main-track boundary and the user invokes Split or Cmd+B
- **THEN** two independent instances preserve source continuity and composition, with the main track unchanged.
#### Scenario: Undo and redo a split
- **WHEN** the user splits either track and invokes Edit > Undo or Cmd+Z, then Edit > Redo or Shift+Cmd+Z
- **THEN** undo restores the original instance and redo restores the exact split once.
#### Scenario: Explicit selection controls the split target
- **WHEN** the user clicks a main or background clip and then scrubs the ruler
- **THEN** the last clicked clip remains the sole split target. Split is disabled outside its interior and never falls through to the other lane.
