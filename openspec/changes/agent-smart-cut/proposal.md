## Why

D029 in [PRD](../../../docs/PRD.md) lets an agent finish a recording without opening the desktop. Existing auto-edit clients depend on pending suggestions.

## What Changes

Add an explicit auto-edit --accept-all option with adaptive pauses, combined review, adoption and final subtitles. Verify command discovery, success, failure and unchanged default output. No graphical interface changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `agent-cli-workflow` adds a supervised opt-in for unattended editing.

## Impact

Share local detection, review decisions and subtitle projection between core, desktop and CLI. Keep the existing plan format.
