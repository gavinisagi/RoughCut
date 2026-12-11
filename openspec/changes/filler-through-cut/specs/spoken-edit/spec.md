## ADDED Requirements
### Requirement: Contextual filler review and through cuts
RoughCut SHALL review word groups in context, preserve meaningful references, and classify uncertain acoustic boundaries for audition.
#### Scenario: Attached next word
- **WHEN** a dispensable phrase abuts the next word without a verified clean edge
- **THEN** show a yellow audition candidate and exclude it from bulk acceptance.
#### Scenario: Accept a verified candidate
- **WHEN** a user accepts a candidate against the original review timeline
- **THEN** remove the same output interval from speech and aligned recording and reproject subtitles.
#### Scenario: Untranscribed speech
- **WHEN** voice activity remains in a transcript gap
- **THEN** re-transcribe the local window and send uncertain results to audition.
