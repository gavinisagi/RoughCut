## MODIFIED Requirements

### Requirement: Show the active AI editing phase
The AI inspector SHALL show ready, preflight, transcription, proofreading, semantic review, completion and failure in the same panel.
#### Scenario: Run and inspect the result
- **WHEN** an AI edit runs
- **THEN** the panel shows the current operation, available progress, cancellation and finally timing and adoption actions with details collapsed.
#### Scenario: Retry after a failure
- **WHEN** semantic review fails after proofreading
- **THEN** the inspector shows the cause and retries from the retained transcript and proofreading checkpoint.

#### Scenario: Inspect a completed one-click semantic review
- **WHEN** a scoped one-click edit completes semantic review and the user opens View Details → Review for a covered clip
- **THEN** the Review stage shows the completed record, the number of automatic cuts, and the retained or removed status and reason of each candidate
- **AND** when the review returned zero candidates it shows an explicit empty result.
