# Changelog

## v2.9.4 — Browser draft persistence hardening

- Store the active working draft in IndexedDB instead of relying only on localStorage.
- Keep a legacy localStorage restore path and best-effort backup for existing v2.9.3 users.
- Complete draft and image-bundle hydration before the workspace is considered ready.
- Display persistence state and visible save errors in the header.
- Add automated persistence regression checks.

## v2.9.3 — Workflow validation and gate hardening

- Shared workflow gate validation, approval fingerprinting, reference identity invalidation, and production handoff checks.
- Draft/stale prompt labeling and workflow integration tests.

## v2.9.5 — AI prompt continuity correction

- Adds a deterministic prompt-continuity context built from the authored scenario, scene locations, scene descriptions, and shot timeline.
- Makes explicit scene locations outrank conflicting global spatial-map defaults; for example, a bedroom scene cannot inherit a stale reception-hall aisle/dais layout.
- Sends authored scene descriptions to prompt generation and requires all described story outcomes to be represented in existing shots where feasible, without adding shots or inventing events.
- Appends mandatory environment and story-action continuity locks to generated prompts so essential source beats are not left solely to the local model's interpretation.
- Adds regression tests for bedroom/reception-hall conflicts and consistent-location preservation.


## v2.9.6 — AI Shot Auto-Repair
- Added a local Ollama shot-repair proposal endpoint that proposes minimal changes to existing shots without changing shot count or IDs.
- Added a reviewable before/after repair panel with Accept and Dismiss actions.
- Accepted repairs clear shot approval and stale generated timeline prompts; the sequence must be reviewed and approved again.
- Repair validation restricts editable fields and rejects invalid timing proposals.
- Existing Shot Intelligence remains advisory and non-destructive.
