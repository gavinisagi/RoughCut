# desktop-interface-language Specification

## Purpose

Allow editors to operate RoughCut in English or Simplified Chinese while preserving the media and language of their content.

## Requirements

### Requirement: Switch the desktop interface language
The desktop SHALL offer English and Simplified Chinese in the top bar and update the editor, inspector, accessible labels, settings and export controls without replacing the current project.
#### Scenario: Switch during editing
- **WHEN** an editor selects English with a Chinese-named asset on the timeline
- **THEN** the controls appear in English, the same clip remains selected and its filename and caption content are preserved.

### Requirement: Remember language independently of transcription
The application SHALL remember the interface preference across launches, initially use Simplified Chinese and keep the Whisper language independent.
#### Scenario: Open after switching
- **WHEN** an editor relaunches after selecting English
- **THEN** the editor starts in English and the prior transcription settings remain available.
