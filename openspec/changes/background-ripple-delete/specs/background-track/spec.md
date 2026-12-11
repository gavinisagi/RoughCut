## ADDED Requirements

### Requirement: Optional ripple on background deletion
The desktop SHALL offer a default-off option to shift later background clips left by the removed timeline duration.

#### Scenario: Confirm deletion
- **WHEN** a user confirms deletion with the option enabled via toolbar or keyboard
- **THEN** deletion and shift occur in one undoable edit, preserving main track timing and existing gaps.
