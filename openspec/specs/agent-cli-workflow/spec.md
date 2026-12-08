# agent-cli-workflow Specification

## Purpose

Provide a discoverable local command line workflow for agents to cut media and retrieve finished artifacts directly.

## Requirements

### Requirement: Discover commands
The CLI SHALL expose a versioned JSON command catalog without loading media.
#### Scenario: Discover a final-result invocation
- **WHEN** an agent invokes capabilities
- **THEN** the response lists supported commands with example arguments including cut with --result.

### Requirement: Retrieve finished artifacts
The cut command SHALL accept --result and emit one versioned JSON document containing absolute paths to produced media and the saved report after successful export.
#### Scenario: Export an input
- **WHEN** an agent requests video or audio output
- **THEN** the command exits successfully with paths to the files it produced.
#### Scenario: Export fails
- **WHEN** the invocation is invalid or processing fails in result mode
- **THEN** stdout contains a JSON error with a code and message and the process exits nonzero.
#### Scenario: Read the full report
- **WHEN** an existing caller invokes cut with --json
- **THEN** stdout still contains the full report.
