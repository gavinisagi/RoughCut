# Pause tightening

## Purpose

Define how the shared planner shortens interior pauses in spoken recordings.
The synthetic examples correspond to tests in `packages/core/test/plan.test.ts`.

## Requirements

### Requirement: Preserve room tone in the target gap

The planner SHALL shorten an eligible interior pause by removing its middle and retaining original audio at its boundaries.

#### Scenario: Tighten an interior pause

- **WHEN** a detected interior pause runs from 10 to 11.63 seconds with the default 0.30-second target
- **THEN** the plan removes 1.33 seconds from inside that pause and leaves 0.30 seconds of the recording

#### Scenario: Pause already meets the target

- **WHEN** an interior pause lasts 0.30 seconds and the target is 0.30 seconds
- **THEN** the planner produces no cut for that pause

### Requirement: Honor a vetoed cut

The planner SHALL retain a disabled cut in the plan and preserve its audio in the computed keep intervals.

#### Scenario: Disable the only proposed cut

- **WHEN** the only cut in a 30-second recording is disabled
- **THEN** the cut remains available to re-enable and the keep interval spans 0 to 30 seconds
