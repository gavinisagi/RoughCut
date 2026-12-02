## 1. Establish alignment evidence
- [ ] 1.1 Build synthetic Chinese recordings and occurrence-level annotations covering duplicates within/across segments, filler, emphasis, corrections and omitted ASR words.
- [ ] 1.2 Measure native token timing on those fixtures; implement validated occurrence anchors and legacy-plan handling.

## 2. Review and splice planning
- [ ] 2.1 Add shared Codex/HTTP response contract, source validation, conflict handling and conservative abstention.
- [ ] 2.2 Resolve local source boundaries against waveform evidence and combine them with existing cuts. Validate protected sounds on fixtures.

## 3. User verification and export
- [ ] 3.1 Implement original/splice audition, reason and evidence display, bulk confirm, skip and undo.
- [ ] 3.2 Use the same timeline for preview, A/V export and subtitle remapping. Check exported media against the preview at frame/sample boundaries.
- [ ] 3.3 Report semantic and acoustic results separately. Require a correct executable cut in the aligned repeated-start fixture and zero protected-point losses in the regression set; validate OpenSpec, build, typecheck and run all tests.
