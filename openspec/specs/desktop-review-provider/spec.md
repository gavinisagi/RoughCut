# Desktop review provider

## Purpose
Select the transcript reviewer in desktop settings and test the same backend before saving.

## Requirements

### Requirement: Codex selection
The desktop app SHALL offer Codex using the existing local login and persist the selected provider.
#### Scenario: Test and review
- **WHEN** the user selects Codex and tests the unsaved settings
- **THEN** two synthetic segments are reviewed by Codex without HTTP credentials
- **WHEN** the user saves and requests a review
- **THEN** Codex receives the transcribed segments and its recommendations leave the cut selections intact

### Requirement: HTTP defaults and diagnostic feedback
The desktop app SHALL apply the displayed default endpoint and model consistently to settings tests and reviews.
#### Scenario: Previously blank fields
- **WHEN** the user opens a legacy configuration with blank endpoint and model
- **THEN** the form contains the DeepSeek endpoint and deepseek-chat model as editable values
#### Scenario: Test fails
- **WHEN** the selected provider fails validation or the request fails
- **THEN** the settings dialog displays the failure reason in red with an explicit failure label
