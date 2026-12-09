## 1. Project lifecycle
- [x] 1.1 Add localized home and project menu actions wired to the existing JSON loader, including legacy JSON.
- [x] 1.2 Implement close and switch handling for dirty state, cancellation and failed saves.
- [x] 1.3 Persist and display recent project references, with deduplication, relocation and removal.

## 2. Background timeline
- [x] 2.1 Expose trim handles with usable hit areas, reuse existing interval edits and enforce valid bounds.
- [x] 2.2 Verify trim continuity, independent timing, undo, persistence and preview/export agreement.

## 3. Acceptance
- [x] 3.1 Exercise import, close, restart, resume, missing paths and failure recovery in both locales.
- [x] 3.2 Verify both handles with a video background and capture the resulting desktop interactions.

## 4. Split history
- [x] 4.1 Route split to the active lane and preserve background source continuity.
- [x] 4.2 Connect menu and keyboard undo/redo and verify both tracks.
