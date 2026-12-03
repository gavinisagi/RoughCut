# llm-settings-test Specification

## Purpose

规定桌面剪辑中的Test the current configuration、Verify review protocol and show evidence、Keep the result tied to the tested values，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Test the current configuration
The settings dialog SHALL test its current LLM fields with the production review request format and two fixed synthetic text segments.

#### Scenario: Unsaved changes
- **WHEN** a user edits the endpoint, key or model and clicks 测试 LLM
- **THEN** the request uses the displayed values and the UI shows 测试中
- **AND** repeated clicks during that request issue no duplicate request; saved settings and the open project remain unchanged

#### Scenario: Incomplete configuration
- **WHEN** a required field is blank or the endpoint is not a valid HTTP(S) URL
- **THEN** the UI identifies the field and sends no request

### Requirement: Verify review protocol and show evidence
The test SHALL report success only when the configured model returns one valid recommendation per sample segment.

#### Scenario: Valid reply in reverse order
- **WHEN** a successful chat completion contains exactly one numeric ID for each sample, each with a keep, drop or review verdict and a string reason
- **THEN** the UI shows “测试通过”, the tested model and 2/2 coverage, with actual recommendations associated with their respective sample text

#### Scenario: Reachable service returns an unusable reply
- **WHEN** HTTP succeeds but the completion is empty, the review array cannot be decoded, or an item has an unknown, missing or duplicate ID, illegal verdict or non-string reason
- **THEN** the UI indicates the response was received but failed review validation and identifies the failing condition

#### Scenario: Transport or service failure
- **WHEN** authentication fails, the model is unavailable, the service rate-limits the request, a network failure occurs or the request times out
- **THEN** the UI shows the available status or failure category and a relevant correction or retry action, without displaying the key or raw response body

### Requirement: Keep the result tied to the tested values
The dialog SHALL invalidate test feedback when the configuration changes and preserve existing save and cancel behavior.

#### Scenario: Stale completion
- **WHEN** a user edits any tested field or closes the dialog before a result arrives
- **THEN** the old completion cannot mark the new values as tested, including after reopening the dialog

#### Scenario: Save or cancel after testing
- **WHEN** the user cancels after a test
- **THEN** the previously saved configuration remains in effect
- **WHEN** the user chooses Save without a successful test
- **THEN** the existing save behavior remains available
