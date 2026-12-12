## Why

Completed one-click edits store a project-scoped semantic review record. The Review stage reads the individual transcript's review flags and can show a start button in place of that completed result.

## What Changes

- Show the completed one-click record in AI Edit → View Details → Review, including retained suggestions and an explicit empty result.
- Keep the completed record tied to the clips covered by the run.

## Capabilities

### Modified Capabilities

- `spoken-edit-card` covers discovery of completed semantic review results.

## Impact

Desktop inspector and spoken-edit regression coverage.
