# Workflow Compliance Audit — v2.9.3

**Audit basis:** direct inspection of the v2.9.2 source, implementation of shared workflow rules, automated Node tests, static checks, and JSX transpilation. Browser end-to-end testing is not claimed.

## Summary

The v2.9.3 release turns the core workflow conditions into pure functions used by both the React application and automated tests. This makes the rules easier to validate and reduces divergence between the written standard and UI checks.

## Verified workflow rules

- Scene confirmation is bound to the exact source scenario, screenplay text, and scene list.
- AI shot planning remains blocked until scene confirmation is current.
- Shot approval requires confirmed scenes and a non-empty, valid, chronologically ordered shot sequence.
- Shot approval is bound to current project data, including timeline, scenes, character/prop/spatial maps, Story Bible, and reference metadata plus stable upload identity/file metadata. Approval also stays unavailable while the active image bundle is still loading.
- Reopening scene review clears scene confirmation and shot approval.
- Timeline-based prompt generation and all four production exports require a current shot lock.
- Non-timeline prompt generation remains available as a draft path and is explicitly labeled as a draft, not a production handoff.
- Project save and JSON backup remain available without approval.
- AI continuity and shot reviews remain advisory; the helper functions do not mutate production data.

## Automated tests

`npm test` uses Node's built-in test runner and verifies:

1. Exact scene confirmation and invalidation when source or scenes change.
2. Shot fingerprint changes when protected project data changes.
3. Reference metadata and uploaded-asset identity changes invalidate approval.
4. Required action, valid start/end timing, project-duration bounds, and chronological order.
5. Shot lock requires a non-empty timeline, confirmed scenes, and an exact current fingerprint.
6. Timeline handoff is blocked without approval; non-timeline output is a draft path.
7. Prompt provenance remains tied to the exact shot fingerprint used at generation time; manually edited prompts are marked for human review.
8. Approval remains unavailable until the active image bundle finishes loading.

## Known boundaries

- This is a local client-side application. These checks are workflow safeguards, not tamper-proof security controls or server-side authorization.
- Reference files are represented in the fingerprint by stable upload identity and file metadata; binary image bytes are not cryptographically hashed.
- The test suite exercises workflow rules and static UI-integration assertions, not browser interactions, IndexedDB behavior, actual Ollama inference, or generated media quality.
- PNG and HTML storyboard visuals remain planning sketches and linked references, not AI-generated cinematic frames.

## Release validation checklist

- [x] Scene confirmation is source/scene-specific.
- [x] Scene confirmation is required for AI shot planning.
- [x] Reopening scene review clears shot approval.
- [x] Shot approval validates required action and timing.
- [x] Shot approval is invalidated by protected project changes.
- [x] Timeline prompt generation requires a current lock.
- [x] Storyboard HTML/PNG, dossier, and CSV exports require a current lock.
- [x] Non-timeline prompts are labeled as drafts.
- [x] Automated workflow-rule tests added.
- [ ] Full Windows browser test with real Ollama connection.
- [ ] Full Vite production build on target Windows environment.
