## 1. Core and compatibility
- [x] 1.1 Add synthetic multi-segment, genuine single-segment, malformed timing and old-plan fixtures.
- [x] 1.2 Preserve ASR boundaries and distinguish timed review rows from pause detection; verify schema migration if needed.

## 2. Review and verification
- [x] 2.1 Update desktop range display, audition, AI verdict mapping and individual deletion; expose identical timings in CLI output.
- [x] 2.2 Verify no new cuts on transcription or recommendation, preserve disabled cuts and round-trip confirmed edits.
- [x] 2.3 Run strict spec validation, build, typecheck, unit and end-to-end tests, and exercise the continuous-speech fixture in the desktop review panel.
