## Context

The agent already receives one versioned result per auto-edit invocation. Reuse this protocol and the desktop editing rules.

![Agent opts in to adaptive pauses, joint review and final captions, receiving a fresh folder or an explicit failure](assets/flow.svg)

生成 Skill：impeccable

## Goals / Non-Goals

One input, editable project, separate SRT and final media. Multi-track composition and global installation remain outside the command.

## Decisions

Embed the offline speech detector in the standalone bundle. Confirm the recommended plan on the original timeline before Whisper. Reuse the desktop adoption guard and subtitle layout. Run combined proofreading and review on one transcript, then send only the surviving units for punctuation. Skip model probes.

## Risks / Trade-offs

Accepting audition candidates can remove useful speech. Require explicit opt-in, preserve source references, expose counts and fail if all speech would disappear. If detection or required AI processing fails, return a failure and keep existing artifacts intact.

## Verification

Run `npm run test:e2e` with FFmpeg on PATH. The smart-edit fixture checks two different input levels, actual media duration, the two-request sequence, transcript corrections, cuts, punctuation, project reload, and structured failures. In a separate local trial using synthetic Chinese speech with Whisper and Codex, a 21 s video produced a 15.16 s export, four tightened pauses and two subtitle cues. One retake crossed Whisper segments and remained in the edit.
