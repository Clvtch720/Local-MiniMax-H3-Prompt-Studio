# Workflow Compliance Audit — v2.9.2

**Audit basis:** direct inspection of `src/App.jsx` and the packaged v2.9.1 source, followed by the v2.9.2 correction described below. This is a static source audit, not a browser end-to-end test.

## Summary

The v2.9.1 implementation already had scene confirmation, shot approval, required-field/timing checks, and guards on timeline prompt generation and production exports. The audit found a state-transition gap: withdrawing scene confirmation did not itself make `shotSequenceLocked` false, because the shot-lock calculation compared only the approved production fingerprint with the current production fingerprint.

## Finding corrected in v2.9.2

**Finding:** Reopening scene review could leave the previous shot approval usable if the source and scene data had not changed. This meant a user could withdraw scene confirmation while `shotSequenceLocked` remained true.

**Correction:**

1. `shotSequenceLocked` now also requires `sceneBreakdownConfirmed`.
2. The **Reopen scene review** action now clears `approvedShotFingerprint` as well as `sceneApprovalFingerprint`.
3. The UI status explicitly tells the user that shot approval was cleared and must be repeated after scene reconfirmation.

## Verified source paths

- `confirmSceneBreakdown()` rejects an empty source, empty scene list, blank scene title, or blank scene description.
- `runAIDirector()` checks `sceneBreakdownConfirmed` before sending the planning request.
- The One-Click AI Director button is disabled while scene confirmation is absent.
- `approveShotSequence()` requires confirmed scenes and validates shot presence, action text, numeric start/end values, positive duration, project-duration bound, and chronological order.
- `requireShotApproval()` guards timeline-based prompt generation when the timeline option is enabled.
- `requireShotApproval()` guards storyboard HTML, storyboard PNG, production dossier, and shot-list CSV exports.
- Project saving and project JSON backup are not gated, so drafts can be preserved.

## Enforcement boundary

The checks are implemented in the client application workflow. They are not server-side authorization controls, and a user who modifies client code or calls internal endpoints directly is outside this UI gate. The app is a local production tool, not a tamper-proof approval or access-control platform.

## Remaining interpretation notes

- The shot approval fingerprint covers source text, duration, timeline, scenes, character/prop/spatial maps, Story Bible, and reference metadata/authority/scope. It does not hash the binary bytes of the reference images themselves.
- Timeline-based prompt generation is gated. Non-timeline or per-scene prompt drafts are not the same as an approved timeline handoff and must remain clearly treated as drafts.
- Storyboard PNG/HTML outputs are planning visualizations, not AI-generated cinematic frames.

## Verification performed for v2.9.2 package

- ZIP archive integrity check.
- `node --check` for the Express server and Vite config.
- Static source assertions for scene confirmation dependency, approval clearing on scene-review reopening, shot validation, and all documented production guards.
- JSX parse/transpile check where the available local parser permits it.

A full `npm install`, Vite production build, and browser end-to-end test must still be run on the target Windows machine. Do not treat this static audit as a substitute for runtime testing.
