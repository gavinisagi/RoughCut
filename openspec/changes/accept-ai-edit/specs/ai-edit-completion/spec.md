## ADDED Requirements

### Requirement: Explicit one-click adoption

The desktop SHALL offer an opt-in action in AI editing to apply available proofreading and review suggestions, then organize the final captions. The normal review and confirmation workflow remains available.

#### Scenario: Complete a single clip

- **WHEN** the user chooses the action on a clip with fixes and located drop or review candidates
- **THEN** the editor applies the fixes and actionable candidates, includes uncertain items, protects user overrides and unavailable timings, and shows the resulting caption counts and undo

#### Scenario: Reuse completed analysis

- **WHEN** the user chooses the action on a reviewed clip or repeats it with unchanged inputs
- **THEN** existing proofreading and review decisions are reused and an unchanged caption layout needs no new request

#### Scenario: Cancel or replace the project

- **WHEN** the user cancels or changes projects during inference
- **THEN** no stale adoption or caption result is committed

#### Scenario: Multiple clips

- **WHEN** several clips are selected
- **THEN** the action processes those clips together, respects unavailable word boundaries, and groups the final captions after cuts

### Requirement: Share model context

The application SHALL avoid duplicate model work without inventing timestamps or overriding manual edits.

#### Scenario: Fresh Codex analysis

- **WHEN** both proofreading and review are needed for a new single clip with Codex
- **THEN** one structured response supplies both, full segment cuts retain local verification, and grouping runs on the retained text

#### Scenario: Existing chapters

- **WHEN** one-click spoken editing receives the same final chapter input
- **THEN** the saved chapters can be reused while explicit reanalysis still calls the model
