## ADDED Requirements

### Requirement: Open and close project files
The desktop editor SHALL expose Import Project on its empty screen and in the project menu, and Close Project in the active project menu.
#### Scenario: Open a previously saved JSON
- **WHEN** a user selects a compatible project JSON via Import Project
- **THEN** the editor restores its saved timeline and media references as the active project.
#### Scenario: Close or switch a modified project
- **WHEN** a user closes a modified project or attempts to open another
- **THEN** the editor offers save, discard and cancel, and retains the current edits on cancellation or save failure.
#### Scenario: Invalid import
- **WHEN** file selection is cancelled or the selected JSON cannot be loaded
- **THEN** the current project and recent list are preserved and a load failure identifies the affected file.
#### Scenario: Close successfully
- **WHEN** the current project closes successfully
- **THEN** the editor returns to the empty screen with recent projects visible.

### Requirement: Remember recent local projects
The editor SHALL persist recent project references across application restarts.
#### Scenario: Resume after restarting
- **WHEN** a project has been successfully saved or opened and the user restarts RoughCut
- **THEN** its name, location and last-opened time appear on the home screen and selecting it opens its saved state.
#### Scenario: Reopen the same file
- **WHEN** the same file is opened again
- **THEN** its single entry moves to the top and same-named files in other directories remain distinct.
#### Scenario: Missing project file
- **WHEN** the recorded file is missing
- **THEN** the user can locate its replacement or remove the list entry without deleting any project or media file.
