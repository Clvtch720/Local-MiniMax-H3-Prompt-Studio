# Changelog

## 2.9.3 — Workflow validation and gate hardening

- Extracted shared workflow rules into `src/workflow-gates.js` and integrated them into the React application.
- Added automated Node tests for scene confirmation, fingerprint invalidation, shot validation, shot lock state, and handoff eligibility.
- Prevented approval from becoming active while the project image bundle is still hydrating.
- Expanded shot approval fingerprints to include stable reference upload identity and file metadata.
- Added explicit prompt provenance: non-timeline prompts are labeled as drafts; timeline output is marked stale if the approval no longer matches current project data.
- Added `npm test`, user-edited prompt provenance labeling, and updated the complete README and compliance audit.

## 2.9.2 — Workflow enforcement correction and documentation consolidation

- Corrected the scene-review reopening transition so it clears shot approval.
- Made the current shot lock dependent on current scene confirmation.
- Replaced the abbreviated README with a complete operating guide based on the supplied historical README and the current v2.9.1 project guide.
- Added the official workflow standard, compliance audit, and preserved historical feature notes.

## 2.9.1 — Workflow confirmation and shot approval gate

- Added explicit scene confirmation before AI shot planning.
- Added explicit shot-sequence approval and lock/unlock controls.
- Blocked timeline-based prompt generation and production exports until approval.
