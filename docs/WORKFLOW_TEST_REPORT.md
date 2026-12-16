# Workflow Test Report — v2.9.5

## Automated result

- Command: `npm test` (`node --test`)
- Result: **20 passed, 0 failed**.

## Coverage

- All v2.9.3 workflow gates, fingerprints, approval, handoff, and export checks.
- v2.9.4 IndexedDB draft persistence and visible save-state checks.
- Explicit bedroom location overrides conflicting reception-hall geography defaults.
- Consistent reception-hall geography remains valid when it agrees with the authored scene location.
- Multi-scene projects receive separate environment locks per scene.
- Conflicting scene summaries and style-opening set descriptions are detected.
- Prompt generation sends authored scenes and appends mandatory environment/story-action continuity locks.

## Static checks

- `node --check server/index.js`: passed.
- `node --check src/prompt-continuity.js`: passed.
- `package.json` JSON parse: passed.
- `npm test`: 20 passed, 0 failed.
- ZIP integrity: checked after packaging.

## Not verified in this environment

- Dependency installation timed out, so the Vite production build and JSX transpilation were not verified.
- Real Ollama prompt generation was not run here.
- Actual browser UI behavior and generated prompt quality must be tested on the user's Windows computer with their selected Ollama model.
- The prompt continuity locks reduce contradictory source context but cannot guarantee how a downstream video model renders the prompt.


## v2.9.6 AI Shot Auto-Repair checks
- 25 automated Node tests pass, including five shot auto-repair wiring/safety regression checks.
- `node --check server/index.js` passes.
- Vite/React production build was not verified because dependency installation timed out in this environment.
- Live Ollama repair quality and browser interaction remain to be tested on the user's Windows machine.


## v2.9.7 automated regression checks

- Autonomous analyze/repair loop is bounded to five repair cycles.
- Loop stops on score above 95, no safe repairs, repeated result, cycle limit, or request failure.
- Approval requires a score above 95 tied to the exact current shot fingerprint and a successful automatic optimization run.
- Optimizer refuses to run against a locked sequence.
- Full automated test suite: 29 passed, 0 failed.
- Browser runtime, real Ollama repair quality, and production build remain to be verified on Windows.
