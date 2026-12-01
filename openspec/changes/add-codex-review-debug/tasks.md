## 1. Core and CLI

- [x] 1.1 Share review prompt construction and add a cancellable Codex runner with a bounded timeout.
- [x] 1.2 Validate complete responses and wire both CLI paths, provenance and diagnostics.

## 2. Verification and documentation

- [x] 2.1 Test with synthetic segments and a fake process for success, empty text, invalid IDs, malformed output, missing executable, authentication, cancellation and timeout.
- [x] 2.2 Verify existing HTTP and offline selection and confirm a suggested drop leaves cuts unchanged.
- [x] 2.3 Document data handling and run a manual synthetic smoke test with an authenticated Codex CLI.
- [x] 2.4 Run strict spec validation, build, typecheck, unit and end-to-end tests before archiving.
