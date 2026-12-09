## ADDED Requirements

### Requirement: Configure final timeline exports
The desktop SHALL show the full export form for a video timeline regardless of the number of instances.
#### Scenario: Split a video and export
- **WHEN** the user splits a video and opens export
- **THEN** the dialog shows timeline duration, editable output path and browser, quality and encoding speed. Rendering uses the selected path, CRF and preset for the complete track, including its backgrounds and edited captions.
