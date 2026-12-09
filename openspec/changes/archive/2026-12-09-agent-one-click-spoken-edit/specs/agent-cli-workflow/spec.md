## MODIFIED Requirements
### Requirement: Discover commands
The CLI SHALL expose a versioned JSON command catalog without loading media.
#### Scenario: Discover a final-result invocation
- **WHEN** an agent invokes capabilities
- **THEN** the response lists supported commands with example arguments including cut with --result and auto-edit with only a media path.
#### Scenario: One-click spoken edit
- **WHEN** an agent passes a recording to auto-edit
- **THEN** it tightens pauses, transcribes retained audio, proofreads and reviews when a provider is available, leaves suggestions pending and writes final media and a report into a fresh directory beside the source.
#### Scenario: Report success or failure
- **WHEN** the workflow finishes
- **THEN** stdout contains one versioned JSON result with absolute artifact paths or a structured error and nonzero exit code.
