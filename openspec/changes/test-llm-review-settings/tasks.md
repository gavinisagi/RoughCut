## 1. Interaction and request
- [x] 1.1 Use the approved local Impeccable workflow for the settings design covering idle, pending, valid and failed results.
- [x] 1.2 Share production request construction and extraction; add synthetic segments, strict item validation, bounded timeout and sanitized diagnostics. Preserve existing review compatibility.
- [x] 1.3 Add typed IPC and settings controls. Bind results to the tested configuration and dialog lifetime.

## 2. Verification
- [x] 2.1 Use a fake endpoint to verify request fields, fixture-only payload, valid reordered results, malformed envelopes and invalid or incomplete verdicts.
- [x] 2.2 Cover authentication, model, rate limit, network and timeout errors. Verify diagnostics omit keys and raw response bodies.
- [x] 2.3 Exercise unsaved changes, repeated clicks, stale responses, retry, cancel and save in the desktop dialog.
- [x] 2.4 Run strict OpenSpec validation, build, typecheck, unit and end-to-end tests, then verify the desktop UI with a synthetic response.
