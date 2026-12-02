## ADDED Requirements

### Requirement: Ground recommendations in the source
The reviewer SHALL reference occurrences in the current transcript and preserve the original order and meaning of retained speech.

#### Scenario: Intra-segment false start
- **WHEN** one timed segment contains two separately aligned occurrences in “我今天，我今天想讲粗剪”
- **THEN** the review can propose deleting only the first “我今天”, identify the second occurrence as evidence, and preview “我今天想讲粗剪”

#### Scenario: Complementary statements or emphasis
- **WHEN** the speaker says “我今天讲粗剪，我今天还要讲字幕” or “非常、非常重要”
- **THEN** the distinct points and intentional emphasis survive bulk apply

#### Scenario: Correction containing negation or numbers
- **WHEN** the speaker says “不是三十，是十三” or supplies a condition on an earlier claim
- **THEN** the system preserves the correction and condition or requests manual review before any deletion

### Requirement: Map only supported spans to executable cuts
The planner SHALL derive cut times locally from validated source alignment and protect neighboring speech.

#### Scenario: Missing evidence
- **WHEN** Whisper omits a repeated occurrence, a token lacks reliable bounds, or a proposed splice would clip a retained sound
- **THEN** bulk apply cannot execute that suggestion and the original media interval remains in the output

#### Scenario: Invalid or conflicting references
- **WHEN** the model references stale or unknown anchors or overlapping proposals remove each other's retained evidence
- **THEN** the affected suggestions cannot modify the plan

### Requirement: Audition and apply a single edit timeline
The app SHALL preview, apply and undo confirmed suggestions using source ranges shared by audio, video and subtitle timing.

#### Scenario: Preview before applying
- **WHEN** the user compares the original with a suggested edit
- **THEN** they can hear both sides of the actual splice and see the removed and retained words while the saved edit decisions stay unchanged

#### Scenario: Export and undo
- **WHEN** a confirmed semantic cut overlaps an enabled pause cut
- **THEN** the duration is deducted once, exported audio and picture follow the preview timeline, surviving captions shift to output time, and undo restores the prior plan including pause vetoes

### Requirement: Conservative shadow evaluation
The initial policy SHALL separate semantic candidates from verified source alignment and leave the edit plan unchanged during evaluation.

#### Scenario: Correct semantic suggestion with disputed timing
- **WHEN** Codex identifies a repeated start but the two alignment paths disagree on which occurrence it refers to
- **THEN** the suggestion is held for review and cannot enter bulk apply

#### Scenario: Reliable timing and preserved information
- **WHEN** both alignment paths locate the same redundant occurrence and the retained onset is protected
- **THEN** the candidate is eligible for splice audition and shadow evaluation records the decision without modifying the timeline
