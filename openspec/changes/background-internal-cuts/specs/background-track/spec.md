## ADDED Requirements

### Requirement: Preserve background clip identity across automatic cuts
Automatic rough-cut and AI deletions SHALL store removed ranges inside each surviving background clip and show internal seams in the timeline.

#### Scenario: Several cuts inside one recording
- **WHEN** an automatic edit removes three ranges inside one background recording
- **THEN** the recording remains one selectable clip, and preview, save and reopen, and export use the same retained frames.

#### Scenario: Deliberate split
- **WHEN** the user manually splits an edited background clip
- **THEN** each side becomes an independently movable clip and keeps the corresponding internal time mapping.

#### Scenario: Legacy project
- **WHEN** a project with separate saved background clips is opened
- **THEN** saved clip identities and positions are retained.
