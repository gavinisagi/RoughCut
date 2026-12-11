## ADDED Requirements

### Requirement: Review and follow captions across clip boundaries
The desktop SHALL display a continuous split sentence once with a yellow review indicator and follow its main-track playback time.

#### Scenario: Split inside a subtitle
- **WHEN** consecutive split clips contain fragments of the same caption
- **THEN** the editor shows one interval spanning the retained fragments and identifies it for review.

#### Scenario: Playback crosses clips
- **WHEN** playback advances to another caption or clip
- **THEN** the active row is highlighted and smoothly scrolled into the center while the inspector retains the selected tab.
