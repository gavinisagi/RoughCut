# background-track Specification

## Purpose

Place and trim background images and video on the final timeline while previewing their composition with the presenter.

## Requirements

### Requirement: Edit a background on the final timeline
The editor SHALL accept images and videos on a background lane sharing the main track playhead, scale and scroll.
#### Scenario: Insert and trim a recording
- **WHEN** a recording is dropped at 10 seconds, moved and trimmed on either edge
- **THEN** the lane and monitor reflect the new range and valid video source offsets without selecting or splitting a main clip.
#### Scenario: Extend a still
- **WHEN** the user drags the end of a still
- **THEN** it covers the selected duration within the project and neighboring background bounds.

### Requirement: Live local composition
The monitor SHALL preview the current composition during playback, scrubbing and manipulation without rendering a temporary movie.
#### Scenario: Modify one background
- **WHEN** the user moves or resizes the background or presenter in the monitor
- **THEN** only the selected interval changes, with original presenter audio and visible captions preserved.
#### Scenario: Cross a boundary
- **WHEN** playback enters or exits a background, including across main instances
- **THEN** the intended layers and source frame are displayed according to the final timeline, matching export.

### Requirement: Preserve background edit intent
The project SHALL preserve local edits through undo, save, reopen and subsequent main-track edits.
#### Scenario: Cut through a background
- **WHEN** a covered main interval is removed
- **THEN** remaining visuals follow retained source spans with matching video offsets.
#### Scenario: Open a legacy project
- **WHEN** a project contains saved presenter layouts
- **THEN** its backgrounds, presenter placement and timing appear on the new lane and survive a save and reopen.

### Requirement: Presenter circle belongs to each background instance
Each background clip instance SHALL own the presenter circle placement, size and crop for its active interval.
#### Scenario: Confirm the source crop on insertion
- **WHEN** an image or video is added via drag-and-drop or the lane import button
- **THEN** the editor SHALL show the main-track source frame at the insertion point for drawing, repositioning and resizing the presenter circle before committing the new clip.
- **WHEN** the user confirms the crop
- **THEN** the clip and its crop are committed as one undoable edit and the monitor shows the composition with an independently movable presenter window.
#### Scenario: Cancel insertion
- **WHEN** the user cancels or presses Escape during circle selection
- **THEN** the pending clip is discarded and the previous selection and playhead are restored.
#### Scenario: Revisit one of two instances of the same file
- **WHEN** the user selects one instance and changes its circle
- **THEN** the playhead stays inside that instance or moves to its start, and the other instance keeps its own composition.
#### Scenario: Deselect, remove and undo
- **WHEN** the user deselects the clip, then deletes it and undoes deletion
- **THEN** deselection preserves its on-air effect, deletion restores full-frame main video throughout the vacated interval, and undo restores the same background and circle transform.
