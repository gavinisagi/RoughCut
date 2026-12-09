## MODIFIED Requirements
### Requirement: Preserve background edit intent
The project SHALL keep each background at its authored final-timeline interval with its original source offset, holds and framing through edits to the main track.
#### Scenario: Cut through a background
- **WHEN** main footage is cut, split, removed or reordered before or under a background
- **THEN** the background starts and ends at the same project times and shows the same background source frame at any retained project time in preview and export.
#### Scenario: Shorten the main track
- **WHEN** the main track ends before a background ends
- **THEN** export stops at the main track end and the full background is preserved through save, reopen and later extension.
#### Scenario: Open a legacy project
- **WHEN** a project contains saved presenter layouts
- **THEN** the visible placement is migrated to project time once and its background edits remain independently undoable.
