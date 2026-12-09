## Decisions
Reuse the rough-stage time mapping, local Whisper and optional alignment, Codex proofreading, desktop semantic policy, review batching, splice verification and exporter. The CLI resolves model tools locally. macOS can use the bundled tools in an installed RoughCut.app. CLI HTTP configuration comes from the existing environment variables. With no connected reviewer, return a transcribed cut with reviewedBy set to null.

Allocate output with mkdtemp to isolate concurrent jobs and preserve previous exports. Model edits remain suggestions in the report, following the desktop one-click workflow.
