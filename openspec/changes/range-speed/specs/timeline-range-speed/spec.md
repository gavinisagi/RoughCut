## ADDED Requirements

### Requirement: Set speed on part of a selected video instance
The desktop editor SHALL let the user select a main or background video instance, mark a nonempty interval inside it, and apply a constant speed without manually splitting the clip.
#### Scenario: Choose the middle of a clip
- **WHEN** the user drags both range handles within the selected clip
- **THEN** the editor shows the target lane, range, speed and resulting duration. Cancel preserves the previous edit.
#### Scenario: Apply, revise and reset
- **WHEN** the user applies 2× to four seconds of previously normal-speed footage
- **THEN** all four seconds of source content play in two seconds. The prefix and suffix retain their previous rates, and the same asset in another instance is unaffected.
- **WHEN** the user applies 0.5× to the same source interval, then resets it to 1×
- **THEN** that interval occupies eight seconds, then four seconds. Rates replace previous values on the intersection and disjoint edits are preserved.
#### Scenario: Invalid target
- **WHEN** the selection is empty, crosses clip boundaries, or targets a still background
- **THEN** applying speed is unavailable and the existing timeline is preserved.

### Requirement: Keep the two lanes independent
The editor SHALL preserve authored source content and recompute duration on the edited lane using the source duration divided by the speed.
#### Scenario: Change main footage under a background
- **WHEN** a main interval changes speed
- **THEN** the remaining main footage and subsequent main clips shift by the duration difference. Main audio follows picture with pitch preserved. Background placements and their frame at a given project time stay fixed; output ends at the revised main end.
#### Scenario: Change only a background
- **WHEN** a background range changes speed
- **THEN** its start stays anchored, its internal suffix and end shift, and the main footage, audio, subtitles and neighboring backgrounds retain their project times. A shortened background reveals the underlying main picture.
#### Scenario: Insufficient room to slow a background
- **WHEN** expansion would overlap the next background or extend an edited background beyond the project end
- **THEN** the editor identifies the limiting boundary before applying and preserves the existing edit.

### Requirement: Use the same time mapping throughout editing and delivery
Playback, scrubbing, caption timing and export SHALL use the same piecewise speed map.
#### Scenario: Captions across a speed boundary
- **WHEN** source-timed speech captions cross a main speed boundary
- **THEN** both endpoints follow their spoken content in preview, burned-in output and SRT. User-authored project-time subtitles keep their specified project times within the visible output.
#### Scenario: Continue editing and reopen
- **WHEN** the user splits or trims a retimed instance, undoes, redoes, saves and reopens it
- **THEN** retained source spans keep their rates and frame continuity. One confirmed speed edit is one undo step. Projects with no speed metadata play at 1×.
