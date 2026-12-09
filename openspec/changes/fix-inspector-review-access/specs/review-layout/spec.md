## ADDED Requirements

### Requirement: Keep inspector navigation clear of scrolling review content
The desktop SHALL reserve separate layout space for the inspector grip, navigation and scrolling review body in both docked and detached modes. The completion heading and model settings action SHALL be fully readable and operable when scrolled into view.

#### Scenario: Review a long completed job in either window
- **WHEN** the editor expands a long transcript, scrolls to the middle and back to the start, then detaches or re-docks the inspector
- **THEN** visible rows and controls never paint over the grip or navigation, and the start of the review shows the full completion heading and settings action.

### Requirement: Reach caption replacement from review navigation
The desktop SHALL provide a clearly labelled action in the review navigation that opens the existing subtitle editor for an eligible transcribed clip, in both supported interface languages.

#### Scenario: Replace a term from a long review
- **WHEN** a single transcribed clip is selected and the editor is reviewing it in either inspector mode, including when there are zero pending suggestions
- **THEN** the editor can open caption find and replace in one action without scrolling to the last row or expanding details, see the current replacement scope, replace matches and use the existing undo operation.

#### Scenario: Return to review or select a clip without a transcript
- **WHEN** the editor returns from caption replacement
- **THEN** the same clip and review decisions remain selected or preserved.
- **WHEN** the selected clip has no transcript or transcription is still running
- **THEN** the interface does not offer an executable replacement action for that clip.
