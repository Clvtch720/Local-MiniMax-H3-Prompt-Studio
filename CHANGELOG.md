# Changelog

## 2.22.0 — Generated video output verification
- Added local video upload and browser-based sampling of up to 10 representative frames.
- Added a vision-model endpoint that compares sampled frames against the original scenario and approved master prompt.
- Added eight-category visual output scoring with deterministic local score calculation, timestamped findings, and explicit uncertainty handling.
- Added file-size, frame-count, image-size, and payload-size validation.
- Explicitly scopes the audit to sampled visual evidence; dialogue, audio, lip-sync, unsampled moments, and exact motion between frames are not certified.
- Added regression tests for scoring, false-pass prevention, API validation, and UI limitations.

## 2.21.0 — One-shot verification and iterative auto-repair
- Added source-first unified master prompt generation directly from the original scenario.
- Removed the hard-coded 30-second target and requirement to generate every individual scene prompt before master prompt generation.
- Added independent eight-category verification with evidence, issue lists, and deterministic local score calculation.
- Added source-constrained automatic repair and re-verification, bounded to five repair rounds.
- Added persistent original prompt, current prompt, audit result, and verification history.
- Added regression tests for score integrity, missing categories, findings, source-first generation, and bounded repair behavior.

## 2.20.0 — Unified complete-video prompt
- Added generation of one unified master prompt for the full 30-second video, in addition to per-scene prompts.
- Requires individual scene prompts to be generated first, keeps scene order and canon continuity, and requests a total 30-second timing plan.
- Added editable master prompt output and copy action.

## 2.19.0 — Project cleanup
- Removed the duplicate `docs/WORKFLOW_STANDARD.md`; the root `WORKFLOW_STANDARD.md` is the canonical workflow standard.
- Updated documentation references to the canonical file.
- Kept historical feature notes, compliance audit, and test report because they contain distinct information.

## 2.16.0
- Fix Script-to-scenes importer displaying `[object Object]` when saved draft/scenario fields contain structured objects.
- Normalize object and array source values into readable text before display and before calling the breakdown endpoint.
- Add regression coverage for structured importer drafts.

