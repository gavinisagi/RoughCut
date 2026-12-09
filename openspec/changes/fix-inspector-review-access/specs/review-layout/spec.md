## ADDED Requirements

### Requirement: Keep inspector navigation clear of scrolling review content
The desktop SHALL reserve separate layout space for the inspector grip, navigation and scrolling review body in both docked and detached modes. The completion heading and model settings action SHALL be fully readable and operable when scrolled into view.

#### Scenario: Review a long completed job in either window
- **WHEN** the editor expands a long transcript, scrolls to the middle and back to the start, then detaches or re-docks the inspector
- **THEN** visible rows and controls never paint over the grip or navigation, and the start of the review shows the full completion heading and settings action.

### Requirement: Reach caption replacement from review navigation
The desktop SHALL show a fourth top-level tab labelled 字幕 (Subtitles in English) immediately after AI 剪辑 (AI edit) when the selected clip has completed AI editing. It SHALL open the existing caption editor, replace the old bottom button and leave the active tab unchanged until selected.

#### Scenario: Replace a term from a long review
- **WHEN** a single clip with completed AI editing is selected and the editor is reviewing it in either inspector mode, including when there are zero pending suggestions
- **THEN** the editor can open caption find and replace in one action without scrolling to the last row or expanding details, see the current replacement scope, replace matches and use the existing undo operation.

#### Scenario: Return to review or select a clip without a transcript
- **WHEN** the editor returns from caption replacement
- **THEN** the same clip and review decisions remain selected or preserved.
- **WHEN** the selected clip has not completed AI editing, including when transcription has finished but review is pending
- **THEN** the fourth tab is hidden. Switching back to a completed clip or reopening its saved project restores the tab.
