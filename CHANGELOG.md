# Changelog

## 2.20.0 — Unified complete-video prompt
- Added generation of one unified master prompt for the full 30-second video, in addition to per-scene prompts.
- Requires individual scene prompts to be generated first, keeps scene order and canon continuity, and requests a total 30-second timing plan.
- Added editable master prompt output and copy action.

# Changelog

## 2.19.0 — Project cleanup
- Removed the duplicate `docs/WORKFLOW_STANDARD.md`; the root `WORKFLOW_STANDARD.md` is the canonical workflow standard.
- Updated documentation references to the canonical file.
- Kept historical feature notes, compliance audit, and test report because they contain distinct information.

# Changelog

## 2.16.0
- Fix Script-to-scenes importer displaying `[object Object]` when saved draft/scenario fields contain structured objects.
- Normalize object and array source values into readable text before display and before calling the breakdown endpoint.
- Add regression coverage for structured importer drafts.


## v2.12.0 — Scene-division scoring and autonomous improvement
- Adds a rule-weighted scene-division score to the automatic screenplay-to-scenes preview.
- Adds a bounded local-Ollama analyze/repair loop with up to eight repair attempts and re-analysis after every candidate.
- Scores are computed locally from structured audit classifications: finding severity, source coverage, chronology, and per-scene review status. Ollama does not choose the numeric score.
- Only strictly higher-scoring candidates replace the current best; equal/lower scores, repeated candidates, and invalid repairs preserve the best-scoring version.
- Shows score history, remaining findings, and whether 100/100 was reached. A perfect score is not guaranteed; the loop stops safely when no improvement is found.
- The user must still review and apply the proposed scene breakdown; scene confirmation and shot-generation gates remain unchanged.

## v2.11.0
- Added AI Scene Suitability Audit for source-to-scene coverage, omissions, unsupported additions, chronology, duplication, and continuity.
- Added scene-by-scene review and severity-ranked findings.
- Scene confirmation now requires a fresh audit matching the exact current scenario and scene list; high/critical issues block confirmation.

v2.10.0 — Automatic scenario-to-scenes division
- Adds a direct **Automatically divide scenario into scenes** action beneath the main Scenario editor.
- Sends the current scenario text to the existing local Ollama screenplay breakdown endpoint; users no longer need to copy it into the separate screenplay importer first.
- Reuses the editable scene preview and explicit Apply to film timeline step; existing scenes are not overwritten until the user applies the proposal.
- Keeps the existing scene-confirmation gate: applying or editing the scene list requires review and confirmation again before shot planning.
- Preserves the original scenario text and uses the same source-faithful scene extraction rules and 30,000-character limit.

# Changelog

## v2.9.9 — Deterministic scoring and non-regressive repair
- Removes Ollama-generated findings from the numeric readiness calculation; AI findings remain visible as advisory review items.
- Readiness score now depends only on objective sequence checks: shot timing, duration coverage, gaps/overlaps, and required shot fields.
- Autonomous optimization tracks the best-scoring analyzed draft and never replaces it with a lower-scoring or equal-scoring candidate.
- Regressions, non-improving repairs, repeated sequences, and exhausted cycles restore and retain the best analyzed draft.
- Approval remains gated by a score strictly above 95, zero structural checks, and the exact current shot fingerprint.
- Adds regression coverage proving AI findings cannot alter the deterministic score.


## v2.9.7 — Autonomous Analyze & Repair Loop

- Adds one-click automatic Shot Intelligence analysis and local Ollama repair cycles, capped at five repair attempts.
- Re-analyzes after each applied repair and stops when the reported production-readiness score is strictly above 95/100.
- Stops safely when no safe repair is proposed, a repair repeats an earlier sequence, a request fails, or the cycle limit is reached.
- Displays cycle history, scores, finding counts, and the reason optimization stopped.
- Requires the successful optimization result to match the exact current shot fingerprint before approval is enabled; manual edits invalidate eligibility.
- Keeps final creative approval with the user and refuses to run the optimizer on an already locked sequence.
- Adds automated regression tests for bounded cycles, stop conditions, fingerprint-bound approval, and lock protection.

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

## v2.9.8 — Readiness scoring and optimization reliability
- Replaced the model-only readiness number with a transparent rule-weighted score; the local model's opinion is retained separately as `aiScore`.
- Initial scoring implementation deducted points for AI-generated findings as well as structural issues. This approach was superseded in v2.9.9 because model findings can vary between analyses.
- Shot Intelligence now receives the confirmed scene breakdown so it can assess shot actions against the approved scene facts.
- Expanded the autonomous repair loop from five to eight repair cycles and explicitly passes structural findings into the repair request.
- Added unit tests for scoring, threshold behavior, and structural validation.
