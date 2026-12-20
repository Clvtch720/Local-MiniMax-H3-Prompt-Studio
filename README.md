## v2.11.0 — AI Scene Suitability Audit

- Adds a local Ollama audit that compares every proposed scene against the scenario and optional screenplay source.
- Reviews scenario coverage, missing story beats, unsupported additions, chronology, duplication, scene boundaries, and adjacent-scene continuity.
- Produces a scene-by-scene review plus actionable findings with severity and scene references.
- Scene confirmation now requires a completed audit for the exact current scenario and scene list. Editing the scenario or scenes makes the audit stale and requires a rerun.
- High/critical findings or a failed overall audit block confirmation; users must correct the breakdown and rerun the audit. Human confirmation remains explicit.
- AI audit output is advisory analysis, not proof of story correctness; review findings against the source.


## v2.9.9 scoring and repair behavior

The production-readiness number is now deterministic and based only on objective shot-sequence checks (timing, target-duration coverage, gaps/overlaps, and required shot fields). Ollama's creative/continuity findings and opinion remain visible as advisory review information and do not change the numeric score.

Automatic Analyze & Repair keeps the best analyzed shot draft. A candidate that scores lower or fails to improve the objective score is rolled back; repeated candidates and the eight-cycle limit also stop the loop. Approval still requires a score strictly above 95, no structural checks, and a matching fingerprint for the exact current project data. Human approval is still required.

## v2.9.3 — Workflow validation and gate hardening

- Extracts scene confirmation, shot fingerprinting, shot validation, lock evaluation, and handoff eligibility into a pure workflow-rules module shared by the application and automated tests.
- Adds Node's built-in test suite for scene confirmation invalidation, shot fingerprint changes, reference metadata changes, required shot fields, timing bounds, chronological order, approval lock state, and draft-vs-production handoff behavior.
- Includes reference asset identity (stable upload ID, file name, size, and type) in the shot approval fingerprint so replacing an uploaded reference invalidates approval. Shot approval remains unavailable until the active project image bundle finishes loading.
- Makes non-timeline prompt generation explicitly a **draft**, not an approved production handoff. Timeline-based generation still requires a current shot lock.
- Displays the generated prompt's provenance: non-timeline draft, currently approved timeline output, or timeline output whose approval has become stale.
- Adds `npm test` for repeatable workflow-rule verification.
- These are local client-side workflow safeguards, not tamper-proof server authorization.

A local-first pre-production, continuity-review, and MiniMax H3 prompt-authoring workspace. The application uses React + Vite, an Express local API, and Ollama running on your computer. It helps turn a screenplay or story outline into a reviewed scene plan, a timed shot sequence, continuity records, and production handoff documents.

> **Production authority:** the user's confirmed scene breakdown and approved shot sequence are authoritative. AI output is a proposal until the user reviews and accepts it. Storyboard planning visuals are not generated cinematic frames.

## Contents

- [What the application does](#what-the-application-does)
- [Requirements](#requirements)
- [Install and run](#install-and-run)
- [Configure Ollama](#configure-ollama)
- [Official production workflow](#official-production-workflow)
- [Confirmation and approval gates](#confirmation-and-approval-gates)
- [Continuity and AI review](#continuity-and-ai-review)
- [Prompt continuity correction](#prompt-continuity-correction)
- [Exports](#exports)
- [Saving, backups, and privacy](#saving-backups-and-privacy)
- [Architecture and API](#architecture-and-api)
- [Troubleshooting](#troubleshooting)
- [Known limitations and enforcement boundaries](#known-limitations-and-enforcement-boundaries)
- [Version history](#version-history)
- [Additional documentation](#additional-documentation)

## What the application does

MiniMax H3 Prompt Studio is a pre-production planning and prompt-authoring tool. Its existing capabilities include:

- Multi-scene film planning and an editable shared Story Bible.
- Script-to-scene breakdown using local Ollama, including one-click division directly from the main Scenario field.
- Character, wardrobe, prop, location, spatial, and scene continuity records.
- Shot timeline, camera coverage, screen direction, blocking, eyelines, and storyboard reference assignments.
- Local AI prompt optimization, scene repair proposals, iterative plan revision, and continuity audits.
- Character and visual identity reference audits using a local Ollama vision model.
- Shot-sequence intelligence review, storyboard planning exports, and production dossier generation.
- Scene confirmation and shot-sequence approval gates.
- Source-first one-shot master prompt generation, eight-category independent verification, evidence-based scoring, bounded iterative auto-repair, and saved verification history.

The complete historical feature notes supplied with the project are preserved in [`docs/FEATURE_HISTORY_SOURCE.md`](docs/FEATURE_HISTORY_SOURCE.md).

## Requirements

- Windows 10/11, macOS, or Linux.
- Node.js 20 or newer recommended.
- npm.
- Ollama installed and running locally.
- An Ollama text model. A vision-language model is required for image-analysis features.
- A modern browser.

The app is local-first. It does not require a hosted AI account or cloud LLM API by default.

## Install and run

1. Extract the ZIP into a writable folder, for example `C:\Projects\minimax-h3-prompt-studio`.
2. Open the extracted project folder in VS Code.
3. Open a terminal in the folder containing `package.json`.
4. Install dependencies:

   ```powershell
   npm install
   ```

5. Start Ollama and check that `http://127.0.0.1:11434` responds.
6. Start the app:

   ```powershell
   npm run dev
   ```

7. Open the Vite URL shown in the terminal. The default is usually `http://localhost:5173`.

The development command starts the Vite frontend and Express API. Keep the terminal open while using the app.

### Production build

```powershell
npm run build
npm start
```

`npm run preview` is available for Vite's local preview workflow.

## Configure Ollama

Example text model:

```powershell
ollama pull qwen2.5:7b
```

Example vision-language model:

```powershell
ollama pull qwen2.5vl:3b
```

The selected model names must match installed models shown by `ollama list`. Model defaults can be changed in the Local AI Engine panel.

Optional `.env` configuration:

```env
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_VISION_MODEL=qwen2.5vl:3b
PORT=3001
```

Restart the app after changing environment variables. If Ollama is hosted on another machine, expose it only on a network you control and configure access deliberately.

## Official production workflow

Follow the stages in order. Do not treat an AI draft as an approved production decision.

### Stage 1 — Source material

Start with a screenplay, episode outline, story treatment, or scenario. The supplied source is the authority for plot events, characters, dialogue, locations, props, and chronology. Unknown details should remain unspecified unless the user explicitly develops them.

### Stage 2 — Scene analysis and confirmation

1. Paste the screenplay or story outline into the Script-to-scenes importer, or create/edit scenes manually.
2. Run the local Ollama breakdown when appropriate.
3. Review the proposed scene order, action, location, time, duration, costume/prop notes, and transitions.
4. Apply the draft only after review.
5. Select **Confirm scene breakdown**.

The confirmation applies to the current source text and scene data. Editing either makes the confirmation stale. Reconfirm before AI shot planning.

### Stage 3 — Shot sequence construction

Build a timed shot sequence against the confirmed scene order and target duration. Where applicable, each shot should define:

- Start and end time.
- Scene assignment and visible action.
- Camera angle, framing, and primary camera movement.
- Coverage role and visible characters.
- Focus subject and eyeline target.
- Blocking and screen direction.
- Transition and 180-degree axis intent.
- Character state and prop ownership/state.
- Storyboard reference and composition notes.

Use One-Click AI Director, camera coverage suggestions, and other AI helpers as drafting aids. The confirmed scene order is the authority; review generated shots rather than assuming they are correct.

### Stage 4 — Human review and revision

Review the complete shot list in chronological order. Check story coverage, action, timing, gaps/overlaps, screen direction, axis, blocking, eyelines, transitions, character/wardrobe continuity, prop ownership, geography, and reference authority. AI findings are advisory. Accept, edit, or reject proposals deliberately.

### Stage 5 — Approve and lock the shot sequence

In the Shot director workflow panel, select **Approve & lock shot sequence**. Approval is blocked unless the scene breakdown is currently confirmed and the shot list passes required validation.

The approval is tied to the current source, duration, shot timeline, scenes, character map, prop map, spatial map, Story Bible, and reference metadata. If the current production data no longer matches the approved fingerprint, the lock is stale and production actions are blocked. Select **Unlock for editing** before intentional edits; after editing, review and approve again.

### Stage 6 — Storyboard and visual production

The current storyboard frames are schematic planning sketches. PNG and HTML storyboards visualize shot intent and linked references; they are not AI-generated cinematic frames. v2.9.2 does not include a ComfyUI, FramePack, or hosted image-generation backend.

Any future visual-generation integration must consume the approved shot sequence and preserve reference authority, character identity, wardrobe, props, environment, and continuity. Generating an image must never mutate an approved shot record.

### Stage 7 — Production handoff

After approval, generate the timeline-based MiniMax H3 prompt and export the approved production materials. Check the exported documents against the approved shot data. If production-critical data changes, the approval must be renewed before handoff.

## Confirmation and approval gates

### Scene confirmation gate

- The current source scenario/script and scene list are fingerprinted together.
- AI shot planning is blocked until the current scene breakdown is confirmed.
- Reopening scene review withdraws scene confirmation and clears the shot approval.
- Changing source or scene data makes the previous confirmation stale.

### Shot approval gate

Approval requires:

- A currently confirmed scene breakdown.
- At least one shot.
- A non-empty action description for every shot.
- Numeric start/end times, with start at or after zero and end after start.
- No shot ending after the project duration.
- Chronological shot-list order.

The approval fingerprint covers the source scenario and screenplay text, duration, timeline, scenes, character map, prop map, spatial map, Story Bible, and reference-image metadata/authority fields. Production actions require a current matching approval.

### Actions protected by the production gate

- Timeline-based prompt generation (when the timeline is included).
- Storyboard HTML export.
- Storyboard PNG contact-sheet export.
- Production dossier export.
- Shot-list CSV export.

Project saving and project JSON backup remain available for drafts. A non-timeline prompt draft is not an approved shot-sequence handoff.

## One-shot master prompt verification (v2.21.0)

The One-shot master prompt panel generates one unified master prompt directly from the original scenario. It does not require every individual scene prompt to exist and does not force the story into a 30-second duration. Existing scene notes are secondary context; the original scenario remains authoritative.

After generation, choose **Verify & auto-repair to 100/100**. The workflow:
1. Audits the prompt against the original source using eight weighted categories.
2. Calculates the score locally from the verifier's structured pass/partial/fail classifications; the model does not choose its own numeric score.
3. Lists evidence, defects, and specific corrections.
4. Repairs the prompt using only source-supported facts, then independently verifies it again.
5. Stops at 100/100 or after five repair rounds, or earlier if the repair model cannot make a meaningful change.
6. Saves the original generated prompt, latest candidate, score, and iteration history in the project draft.

A 100/100 score means the prompt passed the defined source-compliance checklist. It is not proof that a generated video will be visually perfect. Actual model output must still be generated and inspected by a human. If the source lacks a storyboard or duration, the system must not pretend those details were approved source facts.

## Continuity and AI review

The application includes continuity records and review helpers for:

- Character identity, appearance, wardrobe, hairstyle, and physical state.
- Character reference authority and scope.
- Prop identity, ownership, handovers, handling, and location.
- Location geography, environment layout, and spatial anchors.
- Character positions, entrances/exits, travel paths, eyelines, and screen direction.
- Camera coverage, reverse-shot pairing, and the 180-degree axis.
- Shot timing, pacing gaps/overlaps, transitions, and chronology.
- Scene prompts compared with the shared Story Bible and adjacent scenes.

AI reviews are advisory and non-destructive. The model may be wrong or incomplete; verify findings against the source and actual references. The app does not perform biometric face recognition and cannot guarantee that a downstream video model will preserve identity.

## Prompt continuity correction

Prompt generation uses the authored scenario and scene descriptions as story authority. Scene locations take precedence over conflicting global spatial-map defaults. The generated prompt includes a mandatory continuity lock for the authored location and explicitly described story outcomes. The timeline still controls shot count, order, and timing; it must not silently erase a story beat. The model is instructed to fit remaining beats into existing shots where feasible, without inventing events or adding shots.

## Exports

After shot approval, the app provides:

- **Storyboard HTML:** chronological planning storyboard with shot notes.
- **Storyboard PNG:** locally rendered planning sketches, shot metadata, and linked reference thumbnails.
- **Production dossier:** production brief, cast/prop continuity, reference data, and shot cards.
- **Shot-list CSV:** timing and direction fields for spreadsheet workflows.
- **Project JSON:** editable project backup with available image data.
- **MiniMax H3 prompt:** generated from selected project sections and, when enabled, the approved timeline.

The PNG contact sheet is rendered locally in the browser with Canvas. It is not output from an image-generation model.

## Saving, backups, and privacy

- Current working text/settings are autosaved to browser IndexedDB. A localStorage backup is also maintained when browser quota allows.
- Uploaded reference images and their image bundles are stored in browser IndexedDB.
- Saved project snapshots are stored in localStorage; the active working draft uses IndexedDB to avoid the smaller localStorage quota.
- The app waits for draft and image restoration before enabling approval-dependent actions, and shows the current save/restore status in the top bar. A failed save is surfaced instead of being silently ignored.
- Project JSON export creates a portable backup that can include embedded image data.
- Import restores supported project data and image assets.
- Browser cleanup, private browsing, or profile reset can remove local data. Keep regular project JSON backups.
- There is no cloud synchronization or multi-user collaboration in this version.

Prompt and image analysis requests go through the local Express API to the configured Ollama endpoint. No cloud LLM provider is added by this release.

## Automated workflow tests

Run the workflow-rule and UI-integration assertions with Node.js (no Ollama connection is required):

```powershell
npm test
```

The suite verifies scene confirmation, fingerprint invalidation, shot validation, approval-lock state, timeline handoff restrictions, production export guards, and draft/stale/user-edited prompt labels. It does not replace a full browser end-to-end test.

## Architecture and API

- `src/App.jsx` — React application, project state, production workflow, approval logic, and exports.
- `src/workflow-gates.js` — shared, pure workflow fingerprinting, validation, and gate rules.
- `tests/` — Node built-in unit and UI-integration assertion tests.
- `src/styles.css` and `src/index.css` — application styling.
- `server/index.js` — Express API and Ollama integration.
- `vite.config.js` — Vite development configuration/proxy.
- `package.json` — scripts and dependencies.

The Express API provides health/model discovery and local AI endpoints for prompt generation, screenplay breakdown, prompt optimization, scene repair, iterative plan revision, visual identity audit, and shot intelligence/continuity review. See `server/index.js` for the exact routes in this release.

## Troubleshooting

### The app cannot reach the local API

- Start the app with `npm run dev` from the project root.
- Keep both Vite and Express processes running.
- Check whether port `3001` is already occupied.

### The app cannot reach Ollama

- Start Ollama.
- Check `http://127.0.0.1:11434` or run `ollama list`.
- Check `OLLAMA_URL` in `.env`.
- Confirm the selected model is installed.

### A model is missing

Run `ollama list`, pull the required model, or select another installed model in the Local AI Engine panel.

### Vision analysis fails

Use a vision-language model rather than a text-only model. Reduce image size if the model runs out of memory. Performance depends on model quantization, context length, RAM, VRAM, and Ollama offloading.

### Production export is blocked

The scene breakdown may not be confirmed, the shot sequence may not be approved, or the approved data may have changed. Review the scene list, confirm it, review the shot sequence, and approve it again.

### Project data appears to be missing

Check browser localStorage and IndexedDB availability. Restore from a project JSON backup if necessary. Browser storage is local to the browser profile.

## Known limitations and enforcement boundaries

- v2.9.3 does not generate cinematic storyboard images or videos.
- Storyboard sketches are schematic planning aids.
- ComfyUI, FramePack, and external image/video backends are not connected.
- The approval checks are implemented in the application workflow/UI. They are not a server-side authorization system or tamper-proof security boundary.
- Per-scene prompt drafts and non-timeline drafts are distinct from an approved timeline-based production handoff; review their status before external production use.
- Local Ollama output quality and speed vary by model and hardware.
- Camera, transition, and continuity instructions guide downstream generation but cannot guarantee renderer adherence.
- A full dependency installation and browser end-to-end run must be performed on the target computer before production use. Do not infer a successful build from static checks alone.

## Version history

### 2.21.0
- Adds source-first one-shot master prompt generation without forced 30-second compression or a requirement to generate every scene prompt first.
- Adds eight-category prompt verification, deterministic local scoring, evidence-backed findings, and up to five iterative repair rounds.
- Persists prompt versions and verification history in project drafts and exports.



### v2.9.4 — Browser draft persistence hardening

- Moves the active autosaved project draft into IndexedDB, with a legacy localStorage read path and a best-effort localStorage backup for compatibility.
- Waits for draft and image-bundle restoration before marking the workspace hydrated.
- Shows saving, restored, saved, fallback, and failed-save states in the workspace header; storage errors are no longer silently hidden.
- Adds automated checks for IndexedDB draft persistence and visible save failures.

### v2.9.3 — Workflow validation and gate hardening

- Extracts shared workflow gate rules and adds 14 automated rule/integration tests.
- Includes reference upload identity and file metadata in approval fingerprints.
- Labels non-timeline prompt outputs as drafts and marks timeline prompts stale if their original approved fingerprint no longer matches the current locked sequence.

### v2.9.2 — Workflow enforcement correction and documentation consolidation

- Makes current shot approval depend on a currently confirmed scene breakdown.
- Reopening scene review now clears the previous shot approval as well as scene confirmation.
- Preserves the supplied historical feature notes and adds the formal workflow standard and compliance audit.

### v2.9.1 — Workflow confirmation and shot approval gate

- Adds scene confirmation before AI shot planning.
- Adds explicit approve/lock and unlock-for-editing actions.
- Blocks timeline-based prompt generation and production exports until the current production data is approved.
- Persists scene confirmation and shot approval state in project drafts and project data.

### v2.9 — Visual storyboard contact sheet

- Exports a high-resolution PNG contact sheet with planning sketches, timing, shot metadata, action summaries, and linked reference thumbnails.

### v2.8 — AI Shot Intelligence & Storyboard Review

- Adds local Ollama review of timing, pacing, coverage, framing repetition, camera direction, 180-degree axis, blocking, eyelines, transitions, and character/prop continuity.
- Produces advisory findings and next actions; it does not edit shots automatically.

### v2.7 — Script-to-Storyboard Scene Breakdown

- Adds a local Ollama screenplay/story-outline breakdown into an editable chronological scene draft.
- Existing scenes remain unchanged until the user applies the reviewed draft.

### v2.6 — AI Cinematic Prompt Intelligence & Camera Director

- Adds camera-direction controls, local prompt optimization, and deterministic prompt-quality checks.
- Preserves reference/canon constraints and uses reviewable drafts.

Earlier releases and detailed feature notes (v2.5 through v1.0) are preserved in [`docs/FEATURE_HISTORY_SOURCE.md`](docs/FEATURE_HISTORY_SOURCE.md).

## Additional documentation

- [`WORKFLOW_STANDARD.md`](WORKFLOW_STANDARD.md) — binding production workflow and acceptance criteria.
- [`docs/WORKFLOW_COMPLIANCE_AUDIT.md`](docs/WORKFLOW_COMPLIANCE_AUDIT.md) — source-code audit of the current gates and their limitations.
- [`docs/WORKFLOW_TEST_REPORT.md`](docs/WORKFLOW_TEST_REPORT.md) — automated test results and checks that still require a Windows/browser run.
- [`docs/FEATURE_HISTORY_SOURCE.md`](docs/FEATURE_HISTORY_SOURCE.md) — historical README content supplied for this upgrade.

### v2.9.5 — AI prompt continuity correction

- Prompt generation now receives the authored scene list and a deterministic continuity brief derived from the scenario, scene locations, scene descriptions, and shot timeline.
- Explicit scene locations outrank conflicting global spatial-map defaults. For example, a scene located in a bedroom cannot inherit an unrelated reception-hall aisle/dais layout from stale project defaults.
- Authored scene descriptions remain mandatory story source material. The timeline controls shot count/order/timing but must not silently omit an explicitly described outcome; where feasible, the outcome is incorporated into an existing shot without inventing events or adding shots.
- Generated prompts receive a final mandatory environment/story continuity-lock section.
- Adds regression tests for location conflicts and preservation of authored scene actions.


## v2.9.6 — AI Shot Auto-Repair
Shot Intelligence can now be followed by **AI Auto-Repair shots**. The local model proposes minimal changes to existing shots using the confirmed story, Story Bible, character/prop continuity, spatial map, and any available findings. Proposed changes are displayed before they are applied. Choose **Accept and apply repairs** to update the sequence, or **Dismiss proposal** to keep the original shots.

Safety rules: repair proposals cannot add/remove shots or change shot IDs; only approved shot fields can be edited; invalid time ranges are rejected; accepting a repair clears the prior shot approval and stale generated timeline prompt. Re-run Shot Intelligence, review the sequence, and approve it again before production handoff.


## v2.9.7 — Autonomous Analyze & Repair

The Shot Intelligence panel now includes **Auto Analyze & Repair**. It analyzes the current unlocked shot draft, asks local Ollama for minimal continuity-safe corrections, applies those corrections to the working draft, and analyzes again. The process is capped at five repair cycles and stops early if it reaches a reported score strictly above 95/100, if no safe repair is available, if the repair repeats an earlier result, or if a request fails.

The panel shows optimization history and the stop reason. A score above 95 does not auto-approve or lock anything: the user must review the final sequence and explicitly choose **Approve & lock shot sequence**. Approval eligibility is tied to the exact shot fingerprint produced by the successful automatic optimization; editing shots or other protected production data invalidates that eligibility. The optimizer cannot run while the sequence is locked.

**Scoring note:** the readiness score is an assessment returned by the configured local model, not an objective guarantee of production quality. Always review the shots and source story before approval.

### v2.9.8 — Readiness scoring and optimization reliability
- Uses a transparent rule-weighted production-readiness score rather than trusting a model-generated score alone. The model's score is displayed separately as an advisory AI opinion.
- Deducts points for unresolved AI findings, missing shot fields, invalid time ranges, and timeline gaps/overlaps.
- Requires a score strictly above 95, no remaining structural checks, and no medium/high findings before approval can be enabled.
- Supplies the confirmed scene breakdown to Shot Intelligence and expands autonomous optimization to eight repair cycles.
- Shows remaining structural checks and their point deductions in the Shot Intelligence panel.


## v2.22.0 — Generated video output verification

After generating a video, open the One-Shot Prompt panel, upload the rendered video, and choose **Verify generated video**. The browser samples up to 10 frames and sends those images to the configured Ollama vision model. The server compares visible evidence with the original scenario and approved master prompt, then calculates a deterministic score across eight visual categories.

This is a sampled-frame visual audit only. It does not verify audio, spoken dialogue, Mandarin pronunciation, lip synchronization, exact motion between sampled frames, or events not visible in the sampled frames. A 100/100 result means only that all sampled-frame rubric checks passed; it is not a guarantee of the full video.

The video is processed locally in the browser and frame images are sent to the configured local Ollama endpoint. The original video file is not uploaded to a cloud service by this feature.


## v2.23.0 — AI video correction planner
After sampled-frame verification identifies visual findings, use **Create targeted correction prompts** to generate timestamped segment-level replacement prompts. Edit and copy each prompt (or copy all), regenerate only the indicated section in your external video generator, replace the clip in your editor, then upload the revised video and run a fresh audit. Findings without reliable timestamps are kept in a manual-review list. In v2.24.0, the planner can also submit a correction prompt to a local FreeVideo / ComfyUI API workflow when you import a known-good API-format workflow.


Current release: **v2.24.0**. See `CHANGELOG.md` and `docs/VIDEO_CORRECTION_PLANNER_STANDARD.md` for this release.

## FreeVideo / MiniMax H3 local generation (v2.24.0)

The correction planner can now submit an individual segment prompt to a local FreeVideo installation through its ComfyUI API. Import a known-good ComfyUI API-format workflow, map its prompt text node and input key, check the local connection, then submit and monitor correction jobs. See [FreeVideo / ComfyUI integration](docs/FREEVIDEO_COMFYUI_INTEGRATION.md) for setup and limitations.

## FreeVideo integration

The local connector detects FreeVideo's `FreeVideoGenerate.text` input from API-format workflow JSON and preserves the other saved generation settings and references. See `docs/FREEVIDEO_COMFYUI_INTEGRATION.md`.


### v2.26.0 — FreeVideo project continuity manager
Save reusable continuity checkpoints for a production: character and prop maps, Story Bible facts, approved master prompt, reference-image metadata, and FreeVideo generation settings. Compare a loaded API workflow against a checkpoint to detect setting drift while allowing segment prompts to change. Export/import continuity-pack JSON. Reference image binaries remain in the full project export, not in the lightweight continuity pack.

## v2.27.0 — Layered realism and consistency prompts

Scene prompt generation now combines editable project-wide positive and negative rules with per-scene positive and negative instructions. The final unified prompt is assembled in a fixed order and sent through the existing FreeVideo prompt input. Rules are saved with browser drafts and project JSON. See `docs/PROMPT_LAYER_SYSTEM_STANDARD.md`.


### v2.28.0 — One-shot prompt quality and approval gate
One-shot generation now requires explicit global positive and negative rules plus realism, physical plausibility, character/wardrobe/prop/environment continuity, smooth motion and temporal stability instructions. Independent verification and auto-repair check these requirements. FreeVideo production submission requires a 100/100 audit and explicit approval of the exact current scenario/prompt pair; editing either invalidates approval.

### Fixing a one-shot generation HTTP 404

The `POST /api/one-shot/generate` route is provided by the Express server in `server/index.js` and is proxied by Vite to `http://127.0.0.1:3001`. A 404 usually means an older/different API process is occupying port 3001, or the frontend was started without this version's API server.

1. Stop every terminal running this app (press `Ctrl+C`).
2. Open the newly extracted v2.29.4 folder — the folder that directly contains `package.json`.
3. Run `npm install`, then `npm run dev` in that folder. Keep the terminal open; the command starts both Vite and the Express API.
4. Open the Vite URL printed by that terminal, then visit `http://127.0.0.1:3001/api/health`. A healthy API response includes `"appVersion":"2.29.3"`.
5. If port 3001 is occupied by another project, stop that process or set `MH3_API_TARGET` to the correct API host before starting Vite.
