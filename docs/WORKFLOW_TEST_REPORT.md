# Workflow Test Report — v2.23.0

## Automated result

- Command: `node --test` (same suite invoked by `npm test`).
- Result: **56 passed, 0 failed**.
- `node --check server/index.js`: passed.
- React JSX syntax transpilation using the available TypeScript JSX parser: passed.
- ZIP integrity: checked after packaging.

## New v2.22.0 coverage

- Eight-category visual output score is calculated locally from fixed weights.
- Partial, failed, missing, or uncertain categories cannot yield a false pass.
- Findings apply deterministic penalties and block 100/100 approval.
- Video verification endpoint validates frame count, image MIME type, per-frame size, and combined payload size.
- Vision request includes sampled frames, original scenario, and approved master prompt.
- UI samples a local video in the browser and discloses sampled-frame-only limitations.

## Not verified in this environment

- Dependency installation timed out and the package cache did not contain the dependencies; therefore the Vite production build was not run.
- A live Ollama vision request and actual generated-video review were not run.
- Browser decoding support depends on the user's browser and video codec. MP4/H.264 or WebM is recommended.
- The video verifier inspects up to 10 sampled frames; it cannot certify audio, dialogue, lip synchronization, exact motion between frames, or unsampled events. Human review of the full render remains required.


## New v2.23.0 coverage

- Correction planner requires the original scenario, approved master prompt, verified findings, and valid video duration.
- Proposed segment ranges are constrained to the video duration and invalid ranges are rejected.
- Every finding must be assigned exactly once to a correction segment or manual-review item.
- UI supports editable per-segment prompts, individual copy, and bulk copy.
- UI and documentation explicitly state that rendering and clip replacement happen in an external video tool.

## v2.23.0 verification limitations

- The correction-plan endpoint was covered by static contract tests; a live Ollama correction-plan generation was not run in this environment.
- Vite production build remains unverified because dependencies could not be installed in the prior environment (network install timed out and the local cache lacked `@vitejs/plugin-react`).
- Proposed timestamps are approximate anchors derived from sparse sampled-frame findings, not verified edit boundaries. Inspect the full video and adjust ranges before external regeneration.

## v2.24.0 FreeVideo connector verification
- `node --test`: 59 tests pass, including loopback-only host validation, API workflow prompt injection, and connector endpoint/UI contract checks.
- `node --check server/index.js`: pass.
- React JSX syntax transpilation: pass.
- Live FreeVideo / ComfyUI connection and an actual MiniMax H3 render were not available in this build environment; validate with the user's installed FreeVideo workflow.
- Vite production build status depends on local dependency installation; not certified by the static checks above.


## v2.25.0 FreeVideo workflow detection
- Added native FreeVideoGenerate node detection for both visual and API workflow JSON shapes.
- Confirmed API submission requires the API-format node map and auto-maps the `text` input.
- Confirmed correction injection changes only `FreeVideoGenerate.text`, preserving dimensions, duration, seed, and media connections.
- Live FreeVideo queue/rendering was not run in this build environment; validate against the user's local FreeVideo installation.


## v2.26.0 validation
- Added continuity snapshot capture tests, generation-setting drift comparison tests, and continuity-pack validation tests.
- Continuity snapshots autosave with the browser draft and are included in full project JSON snapshots.
- Continuity pack export intentionally contains reference metadata only; image binaries remain in the full project export.

Validation executed for v2.26.0 in the packaging environment:
- `node --test`: 64 passed, 0 failed.
- `node --check server/index.js`: passed.
- React JSX transpilation syntax check: passed.
- Vite production build: not run because project dependencies are not installed in this environment.
- Live FreeVideo / ComfyUI generation: not exercised; requires the user's local FreeVideo runtime and model setup.

## v2.27.0 prompt-layer validation
- Automated tests: 67 passed, 0 failed.
- `node --check server/index.js`: passed.
- React JSX transpilation syntax check: passed.
- Global positive/negative and per-scene positive/negative layers are assembled deterministically and persisted in project data.
- Live Ollama generation and live FreeVideo rendering were not run in this environment.
- Vite production build was not run because project dependencies are not installed in this environment.

## v2.28.0 validation
- `node --test`: 69 tests passed, 0 failed.
- `node --check server/index.js`: passed.
- React JSX transpile syntax check using the available TypeScript parser: passed with 0 diagnostics.
- `npm run build`: not run successfully because Vite is not installed in this environment (`vite: not found`). Install project dependencies with `npm install` on the target machine before building.
- Live Ollama prompt generation/repair and live FreeVideo rendering were not exercised here.
- Production submission now requires a deterministic 100/100 one-shot audit and explicit approval of the exact current scenario/prompt pair. Approval is invalidated by edits.
