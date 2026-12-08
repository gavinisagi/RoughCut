# ai-edit-completion Specification

## Purpose

Let editors cancel a running AI edit, inspect stage timings and review the resulting suggestions before applying them.

## Requirements

### Requirement: AI editing run summary
The inspector SHALL offer cancellation during a run and display elapsed time per executed stage and overall on completion.
#### Scenario: Cancel while waiting
- **WHEN** the user cancels
- **THEN** the pending result is discarded and subsequent stages do not start.

### Requirement: Adopt suggestions across stages
The completed inspector SHALL expose one scoped adoption action above the stage navigation.
#### Scenario: Mixed suggestions
- **WHEN** caption fixes and eligible cuts are pending
- **THEN** the user sees both counts, confirms the duration impact, and can undo the combined edit.
