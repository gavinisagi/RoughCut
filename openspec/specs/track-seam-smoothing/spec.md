# track-seam-smoothing Specification

## Purpose

Let editors inspect and audition joins between retained intervals and carry the selected smoothing into both playback and export.

## Requirements

### Requirement: Inspect retained intervals
The track SHALL show every final retained interval in output order while smoothing is enabled.
#### Scenario: Confirmed rough cut followed by semantic edits
- **WHEN** a single clip references several disjoint intervals of its original source
- **THEN** the track labels the retained parts and each discontinuity can be auditioned.
#### Scenario: Continuous split
- **WHEN** two neighboring instances reference consecutive time in the same source
- **THEN** both parts are displayed and the boundary does not count as a smoothing seam.

### Requirement: Non-destructive seam treatment
Playback and export SHALL share a time-preserving gain envelope at each discontinuity.
#### Scenario: Louder incoming voice
- **WHEN** voiced levels differ appreciably
- **THEN** the louder edge is attenuated locally and a short fade softens the transition.
#### Scenario: Compare a seam
- **WHEN** the user selects a seam marker
- **THEN** a loop around that seam permits switching between original and smoothed audio.
