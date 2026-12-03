# codex-review-debug Specification

## Purpose

规定桌面剪辑中的Explicit Codex review selection、Atomic and diagnosable review，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Explicit Codex review selection
RoughCut SHALL use the configured Codex CLI only when the caller selects it for transcript review.

#### Scenario: Review an existing synthetic plan
- **WHEN** a caller runs `roughcut review --plan synthetic.json --review-provider codex -o reviewed.json` with an authenticated Codex CLI
- **THEN** the output contains keep, drop or review recommendations mapped to their original segment IDs and identifies Codex in reviewedBy
- **AND** suggested drops do not change enabled cuts or export media

#### Scenario: Review immediately after transcription
- **WHEN** the caller selects Codex with `transcribe --review`
- **THEN** the same review contract applies to the newly transcribed segments

#### Scenario: Existing configuration
- **WHEN** the caller omits the provider option
- **THEN** existing HTTP and offline selection rules continue to work without a Codex installation

### Requirement: Atomic and diagnosable review
RoughCut SHALL report a failed explicit Codex review without applying partial results or silently switching providers.

#### Scenario: Invalid response
- **WHEN** a response contains duplicate, missing or unknown IDs, an invalid verdict or malformed JSON
- **THEN** the command exits unsuccessfully with a parsing or validation diagnostic and preserves existing input and output files

#### Scenario: Execution failure
- **WHEN** the executable is missing, authentication fails or execution times out
- **THEN** stderr identifies the failure category without exposing credentials or transcript text and the process releases temporary resources

#### Scenario: No speech text
- **WHEN** every segment has empty text
- **THEN** the caller receives an actionable transcription diagnostic before Codex is started
