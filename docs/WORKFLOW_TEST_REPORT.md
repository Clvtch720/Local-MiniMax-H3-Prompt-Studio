# Workflow Test Report — v2.9.4

## Automated result

- Command: `npm test`
- Runner: Node.js built-in test runner (`node --test`)
- Result: **16 passed, 0 failed**.

## Coverage

- All v2.9.3 scene confirmation, shot fingerprint, approval, handoff, and export gate tests.
- Current draft is written to IndexedDB with a versioned database schema.
- Existing localStorage draft remains a backward-compatible restore fallback.
- Persistence errors are surfaced in the workspace header rather than silently hidden.
- Workspace hydration waits for draft restoration and image-bundle restoration.

## Static checks

- `node --check src/workflow-gates.js`: passed.
- `node --check server/index.js`: passed.
- `node --check vite.config.js`: passed.
- TypeScript JSX parser/transpilation check: passed.
- `npm test`: 16 passed, 0 failed.
- ZIP integrity: checked after packaging.

## Not verified in this environment

- `node_modules` is not included in the uploaded project, and a Vite production build has not yet been run.
- Real browser IndexedDB persistence, refresh recovery, storage-quota behavior, and Windows-specific runtime behavior must still be tested on the user's computer.
- Ollama generation and full browser end-to-end behavior have not been tested here.

Do not interpret the automated workflow tests as proof that the browser persistence fix has passed on the user's machine. The next acceptance test is to run v2.9.4, edit a draft, wait for the header to report it saved, refresh Chrome, and verify that the same draft returns without importing JSON.
