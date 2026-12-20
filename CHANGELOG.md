## v2.29.4 — Explicit runtime and Chinese audio language compliance

- Explicit spoken-language requirements now override the language used to write the scenario.
- English dialogue is translated faithfully into Mandarin Chinese when Chinese dialogue/audio is required; English speech and voice-over are prohibited in that mode.
- Explicit total runtime (including 600 seconds / 10 minutes) is honored even when scene-level durations are absent. Runtime is paced across supplied beats without inventing plot events.
- One-shot verification now checks semantic fidelity of required translations instead of incorrectly demanding verbatim English dialogue.
- Health endpoint reports appVersion 2.29.4.

## v2.29.3 — Scenario source fidelity fix

- Fixes one-shot source selection so an edited Main Scenario takes precedence over a stale imported screenplay draft.
- Retains the Script-to-scenes draft as the source when the Main Scenario is still the untouched starter example.
- Shows which source field was sent to Ollama and how many source characters were included.
- Strengthens the generation instruction to require named characters, events, chronology, props, locations, and exact dialogue from the source.
- Appends the authoritative original scenario verbatim to the generated master prompt so the video model receives the actual story, not only generalized production guidance.
- Updates regression tests for source selection and verbatim source preservation.

## v2.29.1
- Fixes one-shot master prompt generation feedback: status and errors now appear directly below the Generate button.
- Handles unreadable API responses and empty Ollama responses with actionable messages.

## 2.29.0
- Strengthened one-shot verification with source-fact ledger, semantic contradiction review, action/prop state continuity, dialogue attribution, and camera/motion conflict checks.
- Improved repair instructions to resolve conflicts without changing source-required events.

# Changelog

## 2.28.0
- Strengthened one-shot prompt generation with explicit global positive and negative prompt sections.
- Added required photorealism, physical plausibility, identity/wardrobe/prop/environment locks, smooth motion, temporal stability and transition continuity rules.
- Expanded independent verification and repair instructions to audit these requirements.
- Added explicit 100/100 approval gate bound to the exact scenario and prompt; edits invalidate approval.
- FreeVideo correction submission is blocked until the current one-shot prompt passes 100/100 and is explicitly approved.


## 2.26.0 — FreeVideo project continuity manager
- Added project-level continuity checkpoints containing character and prop maps, Story Bible facts, approved master prompt, reference-image metadata, and FreeVideoGenerate settings.
- Added generation-setting drift comparison between a saved checkpoint and the currently loaded FreeVideo API workflow; prompt text is excluded so segment-specific prompts can change safely.
- Added portable continuity-pack JSON export/import with schema and size validation.
- Continuity checkpoints autosave with the current project and are included in full project JSON exports.
- Clarifies that continuity packs store reference metadata, not image binaries, generated videos, or a restorable ComfyUI workflow.
- Added regression tests for snapshot capture, prompt-excluded settings comparison, and import validation.


## 2.25.0 — Native FreeVideo workflow detection
- Updated the connector to recognize FreeVideo's native `FreeVideoGenerate` node and its `text` input rather than asking users to guess a generic prompt node.
- Detects the node in both visual workflow JSON (`nodes[]`) and API-format workflow JSON (node map).
- Visual workflow exports are identified for inspection but explicitly blocked from queue submission; API-format export is required by ComfyUI's `/prompt` endpoint.
- Automatically fills the FreeVideo node ID and `text` input mapping when an API workflow is loaded.
- Server validates the FreeVideo node and refuses to modify unrelated nodes or inputs.
- Adds regression tests proving width, height, duration, seed and media links are preserved while only `FreeVideoGenerate.text` changes.

## 2.23.0
- Added AI video correction planning from verified output findings.
- Groups timestamped defects into bounded segment-level regeneration windows and creates editable replacement prompts.
- Preserves source scenario and approved master prompt as authorities; findings without timestamps are routed to manual review.
- Added per-segment and bulk prompt copying, continuity locks, and explicit external-rendering limitations.
- No automatic video rendering or replacement is claimed; corrected clips must be rendered externally and re-audited.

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


## 2.24.0 — FreeVideo / MiniMax H3 local integration
- Added a local ComfyUI API connector for the FlashML-org FreeVideo MiniMax H3 plugin.
- Added API-workflow JSON import and configurable prompt node ID/input key mapping.
- Added local connection check, per-segment generation submission, ComfyUI job status refresh, and links to returned output files.
- Connector only accepts loopback ComfyUI hosts and changes only the configured prompt input in the imported workflow.
- Added integration setup, boundaries, and troubleshooting documentation in `docs/FREEVIDEO_COMFYUI_INTEGRATION.md`.
- No direct cloud API integration, automatic timeline splice, or automatic segment duration enforcement is claimed.

## 2.27.0
- Added a layered prompt system for scene generation: editable project-wide positive and negative rules plus per-scene positive and negative constraints.
- Added realistic live-action defaults covering identity, wardrobe, environment, prop ownership, anatomy, weight, gravity, contact, temporal stability, and common visual defects.
- Scene prompt generation now combines global rules, scene-specific rules, and the generated scene action into one copy-ready unified prompt for FreeVideo.
- Global and per-scene prompt rules persist in browser drafts and project JSON exports; older projects receive safe defaults.

## v2.29.2 — One-shot API 404 diagnostics
- Confirms the local API build version through `/api/health`.
- Adds a JSON fallback for unknown `/api/*` routes so stale/mismatched API servers report actionable details.
- Improves one-shot generation errors to identify the exact missing route and explain the likely old-server/port-3001 mismatch.
- Allows the Vite API proxy target to be overridden with `MH3_API_TARGET`.
