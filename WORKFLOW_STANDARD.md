# MiniMax H3 Prompt Studio — Official Production Workflow Standard

**Status:** Confirmed project standard  
**Effective release:** v2.9.3  
**Creative approval authority:** User / human director  
**AI authority:** Advisory and draft-producing only

## 1. Governing principle

The confirmed scene breakdown and approved shot sequence are the production authority. AI may analyze, draft, suggest, and report. AI must not silently approve, overwrite, or reinterpret the user's creative decisions.

## 2. Required stage order

1. Source material: screenplay, episode outline, story treatment, or scenario.
2. Scene analysis: create a source-faithful chronological scene breakdown, review it, and explicitly confirm it.
3. Shot construction: build timed shots associated with the confirmed scene order.
4. Human review: inspect and revise action, timing, camera, blocking, coverage, and continuity.
5. Approval and lock: explicitly approve the current shot sequence.
6. Storyboard / visual production: downstream visualization driven by approved shots.
7. Production handoff: generate timeline-based prompts and export approved production data.

Drafting aids may be used earlier only when their output remains a draft and does not bypass the confirmation/approval gates.

## 3. Source fidelity

- Do not present invented events, characters, dialogue, locations, props, costume changes, or motivations as source facts.
- Leave unknown facts unspecified or label them as proposals.
- Preserve chronology and scene intent.
- Keep source text available for comparison.

## 4. Shot record requirements

Each shot should contain, where applicable:

- Stable shot ID and chronological order.
- Start and end time.
- Visible action and scene association.
- Camera angle, framing, and one primary camera movement.
- Transition and screen-direction intent.
- 180-degree axis, blocking, and movement path.
- Visible characters, focus subject, and eyeline target.
- Dialogue only when supplied or explicitly approved.
- Character state and prop state/ownership.
- Storyboard reference and composition notes.

## 5. Scene confirmation

Confirmation applies to the exact current source scenario, screenplay/outline text, and scene list. Any difference makes the confirmation stale. Reopening scene review explicitly withdraws confirmation and clears shot approval. AI shot planning must refuse to run until the current scene breakdown is confirmed.

## 6. Shot approval and locking

Approval applies to the exact current set of:

- Source scenario and screenplay/outline text.
- Project duration.
- Shot timeline.
- Scene list and scene details.
- Character map.
- Prop map.
- Spatial map.
- Story Bible.
- Reference-image metadata, authority, and scope.

Approval requires a currently confirmed scene breakdown, at least one shot, a non-empty action per shot, valid numeric timing, no negative start, end later than start, no shot beyond project duration, and chronological list order.

If current production data differs from the approved fingerprint, approval is stale. Reopening scene review clears approval. A stale or absent approval must never be treated as valid for production handoff.

## 7. Production gate

A current valid approval is required for timeline-based prompt generation and production exports: storyboard HTML, storyboard PNG, production dossier, and shot-list CSV. Draft saving and project JSON backup remain available before approval. Non-timeline and per-scene prompt drafts may be created before approval, but the UI must explicitly label them as drafts and must never present them as approved timeline handoffs. If a previously generated timeline prompt loses its current approval, the UI must identify it as stale.

## 8. Continuity domains

- Character identity and appearance.
- Wardrobe, hairstyle, accessories, and physical state.
- Prop identity, ownership, holder, state, and location.
- Environment architecture, layout, geography, and background elements.
- Spatial continuity: positions, entrances/exits, paths, eyelines, and screen direction.
- Camera continuity: axis, coverage, framing, and movement motivation.
- Temporal continuity: timing, chronology, gaps, overlaps, and transitions.

## 9. AI behavior constraints

- AI outputs remain drafts until accepted by the user.
- AI review is advisory and non-destructive.
- Findings should identify supplied shot/source evidence where supported.
- AI must not claim to inspect image content unless image content was supplied to the model.
- AI must not silently apply revisions to locked data.
- Accepted changes to protected production data must make approval stale.

## 10. Visual generation requirements

Any future image/video backend must:

- Consume only the current approved shot sequence for production generation.
- Preserve reference roles, authority, and scope.
- Preserve character identity and wardrobe unless a deliberate change is specified.
- Preserve prop ownership/state and environment layout.
- Record the approved shot ID and prompt used for each result.
- Never mutate the approved shot record as a side effect of generation.

## 11. Export requirements

Production exports must reflect approved shot data and identify project/version. Draft backups are allowed at any stage but must not be described as approved production handoffs.

## 12. Release acceptance checklist

- [ ] Source and scene breakdown can be reviewed before confirmation.
- [ ] Scene confirmation is required before AI shot planning.
- [ ] Reopening scene review withdraws confirmation and clears shot approval.
- [ ] AI shot planning receives the confirmed scene list.
- [ ] Shots retain scene and timeline relationships.
- [ ] User can edit and review every shot.
- [ ] Approval validates required shot fields and timing.
- [ ] Approval is tied to current production data.
- [ ] Stale approval blocks timeline prompt generation and production exports.
- [ ] AI reviews remain advisory and non-destructive.
- [ ] Project backup remains available at all stages.
- [x] Documentation accurately states implemented gates and limitations.
- [x] Automated workflow rule and UI-integration assertions run with `npm test`.
- [x] Prompt provenance distinguishes draft, user-edited, current approved, and stale timeline output.


## One-shot master prompt verification (v2.21.0)

For users who want one unified prompt from an original screenplay or scenario, use the One-shot master prompt panel. Generate directly from the original source; do not require all individual scene prompts to exist and do not impose a fixed runtime unless the user supplied one.

The source remains authoritative for plot, dialogue, characters, chronology, locations, props, and ending. Technical camera and timing recommendations must be labeled as production choices when no approved storyboard or duration exists.

Run the eight-category verification rubric and use the locally calculated score. Repair only source-supported findings, then verify again. The application stops at a genuine 100/100, after five repair rounds, or when no meaningful repair can be made. A text score is not a guarantee of generated-video fidelity; visual and audio output still needs human inspection. See `docs/ONE_SHOT_VERIFICATION_STANDARD.md`.


## Generated video output verification (v2.22.0)

After the approved one-shot master prompt has been rendered, users may upload the generated video to the output-review panel. The browser samples up to 10 frames from the local video and sends those frame images, the original scenario, and the approved prompt to the configured Ollama vision model. The server validates the payload and calculates a deterministic score across eight visual categories.

A 100/100 score applies only to the sampled visual frames. It is not a full-video certificate and does not verify dialogue, audio, music, lip synchronization, exact motion between samples, or unsampled events. Uncertain categories must be marked partial; missing categories default to failure. Human review of the complete render remains required. See `docs/VIDEO_OUTPUT_VERIFICATION_STANDARD.md`.


## Generated-video correction loop (v2.23)
1. Run sampled-frame output verification against the original scenario and approved master prompt.
2. If findings exist, generate a correction plan from those findings only.
3. Review each bounded time range and edit its replacement prompt before copying it to an external video generator.
4. Keep character identity, wardrobe, props, environment, lighting, style, screen direction, and camera axis consistent with the approved master prompt.
5. Render the segment externally, replace it in the edit, and re-run sampled-frame verification on the revised output.
6. Manually review findings without reliable timestamps and inspect the full video; sparse samples do not establish exact defect boundaries.

The application does not automatically render, splice, or replace video. Segment timestamps are proposed edit windows and must be checked against the actual source video and the external generator's capabilities.
