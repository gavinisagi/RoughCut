## ADDED Requirements
### Requirement: Recover unaligned and intra-sentence candidates
RoughCut SHALL retain lexical hits without word times for audition, re-transcribe retained cue audio, and investigate voiced gaps between words.
#### Scenario: No precise alignment
- **WHEN** a phrase is present but word boundaries cannot be verified
- **THEN** display a yellow listening window with original audio and prevent applying its full duration as a cut.
#### Scenario: Verified isolated phrase
- **WHEN** semantic review recommends deletion and a recovered phrase has clean waveform boundaries on both sides
- **THEN** allow the existing synchronized through-cut workflow.
