# Workflow Test Report — v2.9.3

## Automated result

- Command: `npm test`
- Runner: Node.js built-in test runner (`node --test`)
- Result: **14 passed, 0 failed**

## Coverage

- Exact scene confirmation and invalidation on source/scene changes.
- Shot fingerprint invalidation on protected project changes.
- Reference authority/scope metadata and uploaded-file identity changes.
- Required action, valid timing, duration boundary, and chronological ordering.
- Shot lock dependency on current scene confirmation and matching fingerprints.
- Timeline handoff blocked without approval; non-timeline generation remains a draft path.
- AI Director confirmation guard.
- Timeline prompt-generation guard.
- All four production export guards.
- Reopen-scene-review transition clears scene confirmation and shot approval.
- Draft/stale/user-edited prompt provenance labels.
- Approval remains unavailable until the active image bundle has finished hydrating.

## Static checks

- `src/App.jsx` JSX parse/transpile check: passed using the installed TypeScript compiler's JSX parser.
- `node --check src/workflow-gates.js`: passed.
- `node --check server/index.js`: passed.
- `node --check vite.config.js`: passed.
- ZIP archive integrity: passed.

## Not verified in this environment

- `npm install --no-audit --no-fund` did not complete before the 120-second execution limit.
- Consequently, a Vite production build and live browser run were not performed.
- Real Ollama requests, IndexedDB behavior in a browser, and Windows-specific runtime behavior still require testing on the user's machine.

Do not interpret the automated unit/static tests as a successful end-to-end production validation.
