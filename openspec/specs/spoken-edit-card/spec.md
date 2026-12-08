# spoken-edit-card Specification

## Purpose

Give editors a scoped entry point for spoken edits and show the progress, model connectivity and results of the selected workflow.

## Requirements

### Requirement: Optional spoken editing
The inspector SHALL default to a collapsed advanced section and a single scoped spoken-edit action.
#### Scenario: Manual edit after import
- **WHEN** media is inserted
- **THEN** the user can split immediately without a rough-cut draft or AI job.
#### Scenario: Inspect advanced options
- **WHEN** advanced settings are expanded
- **THEN** rough and AI workflows can be opened individually without executing a job.
#### Scenario: Start spoken editing
- **WHEN** one-click editing is invoked
- **THEN** the selected clips progress from waveform trimming to transcription and configured AI stages, preserving prior checkpoints.

### Requirement: Open advanced tools in full inspector tabs
The inspector SHALL reveal a persistent Quick, Rough, and AI tab bar on the first explicit tool selection.
#### Scenario: Inspect choices before opening a tool
- **WHEN** advanced settings are expanded on first use
- **THEN** the two tool choices are visible and the tab bar remains hidden.
#### Scenario: Open a tool and return
- **WHEN** the user selects Rough or AI
- **THEN** its full panel replaces the shortcut card, and selecting Quick restores the one-click action.

### Requirement: Show the active AI editing phase
The AI inspector SHALL show ready, preflight, transcription, proofreading, semantic review, completion and failure in the same panel.
#### Scenario: Run and inspect the result
- **WHEN** an AI edit runs
- **THEN** the panel shows the current operation, available progress, cancellation and finally timing and adoption actions with details collapsed.
#### Scenario: Retry after a failure
- **WHEN** semantic review fails after proofreading
- **THEN** the inspector shows the cause and retries from the retained transcript and proofreading checkpoint.

### Requirement: Share startup model connectivity
Both editing entry points SHALL expose model configuration and the same startup connectivity result.
#### Scenario: Detect providers independently
- **WHEN** RoughCut starts
- **THEN** it checks eligible providers concurrently, skips HTTP without a key, and tests discovered Codex with synthetic input before showing green.
#### Scenario: Switch editing tools
- **WHEN** the user switches between Quick and AI
- **THEN** both display yellow during detection, green once a provider passes, or red when all candidates are exhausted, without starting another probe.
