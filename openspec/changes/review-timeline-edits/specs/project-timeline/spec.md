## ADDED Requirements

### Requirement: Confirm keyboard deletion of selected timeline clips
The timeline SHALL route Delete and Backspace to the active track selection and show one confirmation naming the track and selected clip or count.
#### Scenario: Overlapping main and background selections
- **WHEN** the user clicks a background clip or main clip and presses a deletion key
- **THEN** only the selected instance or explicit same-track selection is proposed for removal, regardless of the playhead position. Cancel or Escape preserves the project.
#### Scenario: Confirm and undo
- **WHEN** the user confirms
- **THEN** the edit uses the track's existing removal semantics, preserves library and source files, and is reversible in one undo/redo step. Main-track deletion leaves background project-time positions intact.
#### Scenario: Focus and repeats
- **WHEN** typing in an editable field, holding the key with a dialog open, or pressing it with no timeline selection
- **THEN** typing retains native deletion behavior and no additional timeline deletion is triggered.
