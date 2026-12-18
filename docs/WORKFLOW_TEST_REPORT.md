# Workflow Test Report — v2.22.0

## Automated result

- Command: `node --test` (same suite invoked by `npm test`).
- Result: **52 passed, 0 failed**.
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
