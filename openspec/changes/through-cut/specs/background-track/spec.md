## ADDED Requirements

### Requirement: Split both tracks at the playhead
The desktop timeline SHALL split the main clip and background video at the same output time in one undoable edit when the playhead is inside both clips.

#### Scenario: Split synchronized footage
- **WHEN** the user chooses Split both tracks inside both clips
- **THEN** both clips split at the playhead and one undo or redo applies to both tracks.

#### Scenario: Missing background or existing edge
- **WHEN** either track has no clip interior at the playhead
- **THEN** the command is disabled.
