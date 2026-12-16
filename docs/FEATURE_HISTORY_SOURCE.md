# Historical feature documentation supplied with the project

> This file preserves the README content supplied for the documentation upgrade. The current installation, workflow, and enforcement instructions are maintained in the root `README.md` and `docs/WORKFLOW_STANDARD.md`. Where older instructions conflict with the v2.9.2 workflow standard, the current standard takes precedence.

# MiniMax H3 Prompt Studio v2.9
## v2.9 — Visual storyboard contact sheet

- Export the complete chronological storyboard as a high-resolution PNG contact sheet.
- Each shot tile includes a planning-frame sketch, time range, camera/framing metadata, action summary, focus/transition details, and its linked reference image when available.
- The existing HTML storyboard and production dossier exports remain available.
- PNG rendering happens locally in the browser; no image-generation API is required.

## v2.8 — AI Shot Intelligence & Storyboard Review

- Adds a local Ollama shot-sequence review endpoint (`POST /api/shot-intelligence`).
- Reviews timing, pacing gaps/overlaps, shot coverage, framing repetition, camera direction, 180-degree axis, blocking, eyelines, transitions, and character/prop continuity.
- Produces a 0–100 advisory production-readiness score, strengths, coverage gaps, prioritized findings with evidence, and suggested next actions.
- Every finding is tied to supplied shot fields; the model is instructed not to invent story facts or claim to have inspected image tokens.
- Review is non-destructive: no shot is changed unless the user edits it manually.
- Adds a responsive results panel with severity levels and sequence-wide feedback.
- Uses the configured local Ollama text model; no cloud AI service is added.

## v2.7 — Script-to-Storyboard Scene Breakdown

- Adds a local Ollama screenplay/story-outline breakdown endpoint (`POST /api/breakdown-script`).
- Converts a pasted script into a chronological draft of up to 30 scenes with title, action, location, time, estimated duration, costume/prop continuity, and transition notes.
- Shows a reviewable scene breakdown before applying it; existing scenes are preserved until the user explicitly applies the draft.
- Enforces source-faithful extraction: the model is instructed not to invent characters, plot events, dialogue, locations, wardrobe changes, or props. Unknown facts remain unspecified.
- Includes input-size limits, output validation, duration bounds, and local-only Ollama processing.

## v2.6 — AI Cinematic Prompt Intelligence & Camera Director

Research-informed from the supplied Luma, LTX, PixVerse, MiniMax H3 Prompt Generator, and Awesome MiniMax H3 Prompts references.

- Adds a Camera Director with generation mode, shot size, camera angle, one primary camera movement, lighting direction, style anchor, and optional audio direction.
- Adds a local Ollama prompt optimizer for the active scene.
- Applies concise prompt structure, subject/action priority, concrete cinematography language, positive constraints, and canon preservation.
- Image-to-video/reference mode prioritizes motion and camera behavior instead of repeating visible reference details.
- Includes prompt findings and a reviewable optimized draft. Applying the draft is a separate user action.
- Adds a deterministic client-side prompt inspection helper for empty prompts, overlong prompts, generic adjectives, stacked camera moves, conflicting pace, reference-image over-description, and negative-list phrasing.
- No cloud AI service is added. The new `POST /api/optimize-cinematic-prompt` endpoint uses the configured local Ollama text model.
- Audio direction is optional and should be used only when the selected generation workflow supports audio. There is no separate negative-prompt field in this optimizer, so constraints are expressed positively.

## Research rule summary

- Luma: six-part prompt framework, front-loaded priorities, one camera move, reference-image and character consistency guidance.
- LTX: seven-part structure including audio, explicit camera/lighting direction, transition and sound continuity.
- PixVerse: concise high-signal prompts, avoid vague quality terms, stacked camera moves, generic negative lists, speed overload, and restating image references.
- MiniMax H3 Prompt Generator: generation modes, reference roles, timed shots, global audio and editable drafts.
- Awesome MiniMax H3 Prompts: reference mapping, time-coded shots, character/prop continuity, camera paths, and evidence-aware review.




## v2.5 — AI Character & Visual Identity Lock

- Adds a dedicated **AI Character & Visual Identity Lock** panel.
- Analyzes up to 8 selected character/wardrobe reference images per audit with the configured local Ollama vision model.
- Extracts visible identity anchors, wardrobe, hairstyle, accessories, injuries/physical state, and uncertainty notes.
- Compares visual profiles against the Character Map, Story Bible, and generated scene prompts using the configured local Ollama text model.
- Reports severity-ranked findings with affected characters/scenes/references and suggested corrections.
- Respects reference authority and declared scope; inspiration-only images are not treated as binding canon.
- The audit is advisory and read-only. It does not edit prompts, perform biometric face recognition, or guarantee video-generator identity preservation.
- Adds `POST /api/visual-identity-audit`. The endpoint uses only the local Ollama text and vision models; no cloud AI API is introduced.

## v2.4 — AI Scene Repair & Auto-Continuity Correction

This release builds on v2.3 and adds a review-before-apply repair workflow for generated scene prompts. In the Multi-Scene Film Director, generate a scene prompt, then choose **AI repair scene continuity**. The local Ollama model compares the selected prompt with the ordered scene list, adjacent scene details, the shared Story Bible, and global character/prop maps. It returns a proposed complete prompt, a list of proposed changes, and unresolved uncertainties. You can edit the proposal, accept it, or discard it. The original prompt is not overwritten until you accept the repair. After accepting, run the full continuity audit again.

Repairs are intentionally conservative: the model is instructed not to invent events, dialogue, characters, props, wardrobe changes, injuries, handovers, or time jumps. AI output still requires human review.

### v2.4 API

- `POST /api/repair-scene` — prepares a continuity-safe replacement prompt for one existing scene.
- Requires the selected `sceneId`, the full ordered `scenes` array, Story Bible, character map, and prop map.
- Uses the configured local Ollama model; no cloud AI service is added.

---


## What's new in v2.3

- **AI Film Continuity Auditor:** expanded local Ollama audit covering character identity/appearance, wardrobe/hairstyle/injuries/physical condition, prop identity/ownership/transfers/positions, location geography, chronology/day-night progression, scene transitions/action carry-over, and generated prompts against the shared Story Bible.
- **0–200 second audit window:** set the audit endpoint with a slider; the auditor checks the requested timeline from 0 seconds through that endpoint, capped at 200 seconds.
- **Scene-to-scene comparison:** the auditor is instructed to compare adjacent scenes and shots, use supplied timing where available, and flag missing timing rather than invent timestamps.
- **Actionable report:** up to 20 findings with severity, category, affected scene/shot/entity, explanation, and suggested correction. The audit is read-only and never silently edits the project.
- Retains the v2.2 multi-scene workflow, Story Bible, local-only Ollama processing, project import/export and all existing production tools.

## What's new in v2.2 — Multi-Scene Film Director

## What's new in v2.2

- **Multi-scene film planning:** create, select, edit, and remove connected scenes in film order.
- **Shared Story Bible:** every scene prompt receives the same project-level premise, world rules, character facts, prop facts, continuity rules, and unresolved story threads.
- **Character identity continuity:** scene prompt generation includes the shared character map and instructs the local model to preserve identity across scenes.
- **Costume and character-state tracking:** each scene has dedicated wardrobe/state continuity notes.
- **Props and ownership tracking:** each scene records prop state and ownership expectations.
- **Location and time progression:** define each scene's location, time, and duration; the scene list displays cumulative film duration.
- **Scene transitions:** specify how each scene connects to the next, including cuts, match cuts, dissolves, time jumps, and carry-over action.
- **Individual scene prompts:** generate, edit, and copy a separate local-AI prompt for each scene. Scene prompts include the ordered film outline and shared continuity context.
- **Portable project data:** scenes and their generated prompts are included in browser autosave, saved projects, and JSON export/import. Existing v2.2 projects remain importable and receive a starter scene based on their scenario.

## Existing v2.2 features retained

All v2.2 capabilities remain: reference-image management, character and prop maps, shot timeline and continuity ledger, storyboard, spatial geography, Story Bible extraction, Iterative Director, production consistency review, prompt history, and local Ollama generation.

# MiniMax H3 Prompt Studio v2.2

A local-first workspace for planning, directing, checking, and writing structured MiniMax H3 video prompts. Prompt writing and reference-image analysis run through Ollama on your computer. The app does not call a cloud LLM API.

## What's new in v1.8 — One-Click AI Director Mode

- Start with a scenario and any uploaded visual references; opening and ending images remain optional.
- The local vision model analyzes each supplied image, then the local text model creates a complete structured production plan.
- Automatically fills the visual style, scene summary, style opening, camera and motion direction, audio/music, character map, prop ownership map, scene geography, shot timeline, coverage roles, axis, blocking, storyboard references, and continuity notes.
- Shot timing is normalized locally to cover the selected duration continuously, with no timing gaps or overlaps.
- Existing uploaded images are treated as evidence; the planner uses their exact Picture tokens and respects start/end frame roles.
- The generated plan replaces the current editable production settings and timeline. Review and refine the result before generating the final MiniMax H3 prompt.
- Planning and image analysis run locally through Ollama. Model output quality and video-renderer adherence vary; the tool does not guarantee a particular rendered result.

## What's new in v1.7

- Export a self-contained, offline production dossier in HTML. It includes the production brief, technical settings, cast and character continuity table, prop ownership/handling sheet, chronological shot list with storyboard panels, embedded reference images and their authority/scope notes, plus the generated prompt when available.
- Export a spreadsheet-friendly UTF-8 CSV shot list with timing, coverage, camera, axis, cast, focus, action, blocking, transitions, dialogue, linked reference tokens, and storyboard notes.
- Keep the v1.6 storyboard-only HTML export for a lighter visual handoff.
- All exports are generated locally in the browser; images are embedded in the dossier so it can be opened offline.

## What's new in v1.6

- Live per-shot storyboard sketches, linked reference tokens, editable composition notes, a chronological storyboard overview, and offline HTML export.

## What's new in v1.5

- Add a per-shot cinematic coverage plan: master/establishing, two-shot, over-the-shoulder, single, reaction, insert, cutaway, POV, or neutral transition.
- Record the camera side of the 180-degree axis, visible characters, focus subject, eyeline target, and optional reverse-shot partner.
- Use **Auto-plan camera coverage** to fill only unassigned fields with editable heuristic suggestions based on each shot's action and framing.
- The continuity inspector flags unexplained axis crossings, missing reverse-shot partners, and paired reverse shots assigned to the same axis side.
- Local Ollama prompt instructions now preserve coverage intent and eyeline continuity without inventing extra shots or moving the room geography.

## What's new in v1.4

- Set each reference image's authority: **Primary authority**, **Supporting reference**, or **Inspiration only**.
- Define the exact scope governed by each image, such as a central aisle, one character's wardrobe, a prop design, or a lighting setup.
- Vision analysis and final prompt generation now receive authority and scope metadata for every image.
- Prompt instructions distinguish primary sources from supporting and inspiration-only references, and tell the model not to broaden an image beyond its declared scope.
- The rule-based inspector flags multiple primary references assigned to the same visual domain and broad, unscoped primary references. These checks are advisory.

## Retained v1.1 features

- Edit generated prompts, compare with earlier versions, and copy individual Markdown sections.
- Choose which prompt sections to request from the local model; output structure and compliance can vary by model.
- Rule-based reference conflict warnings for contradictory usage notes.

## Retained v1.0 features

- **Persistent reference images:** current-project image uploads are autosaved in browser IndexedDB, separate from the smaller text/settings draft in localStorage.
- **Saved-project image bundles:** clicking Save stores that project's reference images in IndexedDB; reopening a saved project restores them.
- **Portable image-inclusive exports:** Export creates a JSON project containing its settings, shot timeline, generated prompt, reference metadata, and embedded image data. Import restores the images as well as the project.
- **Prompt history:** generated prompt versions are retained in browser localStorage (up to 40) and can be restored into the output panel.
- **Quick scene templates:** establishing shot, dialogue scene, character entrance, action sequence, and reaction shot starters.
- Retains reference roles and relationship notes, environment/wardrobe locks, character and prop maps, shot-level camera/blocking controls, audio direction, and the rule-based quality inspector from earlier versions.

## Requirements

- Windows 10/11 64-bit (or another supported Node.js platform)
- Node.js 20 or newer
- Ollama installed and running: https://ollama.com/download
- A local text model and local vision model. Example defaults:

```powershell
ollama pull qwen2.5:7b
ollama pull qwen2.5vl:3b
```

The models are configurable in the Local AI Engine panel. On an 8 GB GPU, model fit and speed depend on quantization, context size, system RAM, and Ollama offloading. If the 7B text model is too slow or runs out of memory, choose a smaller installed text model.

## Run on Windows

1. Extract the ZIP into a new folder.
2. Open PowerShell inside the extracted `minimax-h3-prompt-studio` folder.
3. Install dependencies:

```powershell
npm install
```

4. Start the frontend and local API:

```powershell
npm run dev
```

5. Open http://localhost:5173.

The local API listens on `127.0.0.1:3001` and connects to Ollama at `http://127.0.0.1:11434` by default.

## Where project data is stored

- Text/settings draft, saved-project list, and prompt history: this browser's localStorage.
- Current project image uploads and manually saved project's image bundles: this browser's IndexedDB database (`mh3-image-store`).
- Exported JSON: includes embedded image data, so files can be larger when many/high-resolution images are used.
- Import: restores text/settings and embedded images from previous JSON exports. Older JSON exports without images still import as text-only projects.

Browser storage is local to the browser profile and can be cleared by browser data cleanup. Keep exported JSON backups for important projects. Large image collections may exceed browser storage limits; if autosave cannot store an image bundle, export the project and keep a backup. Image files are resized locally in the browser before being sent to the local Ollama backend for analysis.

## Privacy and operating limits

- Prompt and image analysis requests go to the app's local backend and Ollama on your computer; no cloud LLM API key is required.
- This is a prompt-writing workspace, not a MiniMax video renderer. It does not submit jobs to a hosted MiniMax service.
- There is no per-prompt cloud API charge, but local usage is limited by hardware, memory, time, electricity, and model licenses/terms.
- Camera, transition, and continuity instructions guide prompt generation; they are not guaranteed controls in the eventual video renderer.
- The quality inspector is rule-based and advisory. Review generated prompts and reference assignments before using them.
- Picture tokens remain stable when an image is removed during the active project session; token numbering is based on the upload sequence stored with the project.

## Build

```powershell
npm run build
```

## Git

```powershell
git init
git add .
git commit -m "MiniMax H3 Prompt Studio v1.8"
```


## v1.4 — Shot-by-shot continuity ledger

- Each shot now has a character visibility ledger: present, entering, exiting, or off-screen, plus position/eyeline notes.
- Each shot now has a prop possession ledger: holder or stationary/off-screen state, plus location/handling notes.
- The rule-based inspector flags unexplained character reappearances, likely left/right position jumps, and prop holder changes without an explicit handover.
- Local Ollama prompt generation receives these shot-level records and is instructed to preserve them across adjacent shots.
- Ledger data is stored inside each timeline shot, so it follows existing autosave, project save, and JSON export/import behavior.
- Checks are advisory and cannot guarantee that a video model will render continuity correctly.


## v1.4 — Scene geography & choreography map

- Define room/camera orientation and fixed geography anchors such as the entrance, central aisle, dais, pillars, and guest seating.
- Assign each named character a default scene zone and facing direction.
- View a simple nine-zone room-planning diagram showing character home zones.
- Override a character's zone per shot in the continuity ledger.
- Rule-based continuity inspection flags unexplained zone changes between adjacent shots.
- Local Ollama generation receives the geography map and is instructed to preserve fixed room layout, background guest seating, and physically plausible movement paths across camera changes.
- Geography settings are included in browser autosave, saved projects, and JSON export/import.

The zone diagram is a planning aid, not a measured floor plan or a guarantee that a video model will reproduce exact coordinates.


#### v1.7 — Production Export & Shot Package Manager
- Adds a complete production dossier export as one self-contained HTML file, with embedded reference images, brief, settings, cast/prop continuity sheets, shot-by-shot storyboard, and generated prompt.
- Adds a CSV shot-list export suitable for spreadsheet editing and production tracking.
- Retains the standalone storyboard HTML export for quick visual review.
- Exported documents are created locally and work offline; they do not upload project data.

## v1.6 — Director's Storyboard & Visual Shot Planner
- Adds a live schematic storyboard frame to every shot, based on framing, camera angle, visible characters, and the shot continuity ledger.
- Adds editable storyboard notes and a per-shot link to an uploaded reference image token.
- Adds a chronological storyboard sequence with shot timing, coverage role, and linked reference thumbnail.
- Exports a self-contained, print-friendly HTML storyboard document that can be opened offline and printed or saved as PDF.
- Storyboard guidance is included in the local generation request; sketches are planning aids, not rendered reference images.


## v1.9 — Iterative Director

- Add a natural-language instruction in the Iterative Director panel to revise an existing production plan without rebuilding it.
- The local Ollama model returns a minimal JSON patch; the app merges changes by existing shot, character, and prop IDs.
- Unmentioned settings, scenario text, reference image tokens, and shot ordering are preserved. Shot timing is left alone unless the instruction explicitly asks to change it.
- Use **Undo last revision** to restore the plan state from immediately before the most recently applied revision.
- The revision endpoint is local (`POST /api/revise-plan`) and uses the selected Ollama text model. No cloud API is used.
- Review every AI revision before generating the final prompt. Model suggestions can be incomplete or incorrect; the app limits updates to supported fields and existing entity IDs.


## v2.0 — Production Consistency Review

- Adds a local Ollama-powered full-plan consistency audit alongside the Iterative Director.
- Checks the scenario against the shot list, timing, character/prop continuity, room geography, camera axis/screen direction, reference authority/scope, and audio direction.
- Reports severity, category, affected shots/entities, explanation, and a suggested correction.
- Review is read-only: it never silently changes the production plan. Apply any corrections yourself through the editor or Iterative Director.
- Uses the configured local Ollama text model; no cloud API or per-review fee.
- AI findings are advisory and must be checked against the actual scenario and reference images.


## What's new in v2.2 — Story Bible & Director Memory

- Adds an editable project-level Story Bible with premise, world rules, character facts and relationships, important prop facts, continuity rules, and unresolved story threads.
- Use **Extract facts from this project** to ask the local Ollama text model to build or refresh the Story Bible from the scenario, cast/prop maps, geography, and shot timeline. The extractor is instructed to use supported facts only and leave uncertainty unresolved.
- Story Bible content is included in browser draft autosave, saved project snapshots, JSON export/import, iterative revision context, full-plan consistency review, and final prompt generation.
- Prompt generation and revisions are instructed to treat confirmed Story Bible facts as project canon and not invent resolutions for open threads.
- Story Bible is project-scoped browser data, not permanent model memory and not automatically shared between projects. Edit and verify AI-extracted facts; the model may misread or omit details.
- All extraction runs through the local Ollama server. No cloud LLM API is used.
