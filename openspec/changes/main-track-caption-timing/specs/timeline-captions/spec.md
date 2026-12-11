## ADDED Requirements

### Requirement: Authored subtitles follow the main track
The editor SHALL resolve authored subtitles using the retained footage and playback rate across the whole main timeline.

#### Scenario: Split then delete
- **WHEN** a user splits both tracks and deletes a main clip
- **THEN** subsequent captions move earlier by its output duration, removed footage loses its captions, and undo restores their times.

#### Scenario: Existing project
- **WHEN** an existing project stores edits as absolute subtitle times
- **THEN** loading anchors them to the saved main timeline before further editing.
