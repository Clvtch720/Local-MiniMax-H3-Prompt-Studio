# One-shot prompt verification standard — v2.29.0

## Purpose
Evaluate one unified video-generation master prompt against its original screenplay, scenario, or episode outline. The original source is the authority. Scene breakdowns and per-scene prompts are secondary production aids.

## Workflow
1. Generate one master prompt directly from the original source.
2. Independently verify the candidate against all eight categories.
3. Calculate the score in application code, not in the language model.
4. Repair only source-supported defects.
5. Re-run the verifier after every repair.
6. Stop at a fully passing 100/100, after five repair rounds, or when the repair model cannot produce a meaningful change.

## Weighted rubric

| Category | Weight |
|---|---:|
| Original scenario fidelity | 20 |
| Character identity and wardrobe | 15 |
| Action and chronological continuity | 15 |
| Environment and prop continuity | 15 |
| Camera and cinematic direction | 10 |
| Timing and transitions | 10 |
| Dialogue and audio | 5 |
| MiniMax H3 prompt suitability | 10 |
| **Total** | **100** |

## Status-to-score mapping
- Pass: 100% of category weight.
- Partial: 50% of category weight.
- Fail or missing category: 0% of category weight.
- Findings also deduct points: critical 20, high 12, medium 6, low 2.
- A category marked pass while carrying issues is downgraded to partial.
- A 100 score is not approved if any finding remains.

## Source fidelity rules
- Preserve source chronology, actions, outcomes, character facts, dialogue, locations, props, and ending.
- Do not invent plot beats, dialogue, characters, props, powers, or outcomes.
- If no storyboard exists, technical camera choices may be recommended but must not be described as source-approved.
- If no duration exists, do not force a fixed runtime. Any proposed runtime must be labeled as an estimate.
- Preserve exact source-language dialogue.

## Limitations
A passing score demonstrates compliance with the defined text prompt rubric. It cannot guarantee that MiniMax H3 will render every face, prop, action, lip movement, or transition correctly. Generated video requires separate human visual and audio inspection.


## v2.28.0 mandatory prompt layers and approval gate

Every one-shot master prompt must contain global positive rules, global negative rules, source-faithful scene/action progression, realism and physical-plausibility constraints, character/wardrobe/prop/environment locks, and smooth-motion/temporal-continuity guidance. The independent verifier must explicitly assess these requirements. The deterministic eight-category score remains the scoring authority. Production approval is separate from scoring and is bound to the exact original scenario plus exact prompt text. Any edit invalidates approval. FreeVideo submission is blocked unless the current prompt has passed 100/100 and the user explicitly approves it. A 100/100 prompt score is not a guarantee of rendered-video quality.


## v2.29.0 semantic and contradiction audit
The verifier must build a source-fact ledger and evaluate meaning, not merely the presence of headings or keywords. It checks chronological state transitions, character positions, prop ownership/state, exact dialogue and speaker, positive/negative conflicts, camera/motion compatibility, physical contact and follow-through, and per-beat actionable constraints. Findings require source evidence and a minimal source-faithful repair. Unverifiable details remain partial rather than being guessed. Repairs preserve required source actions and resolve only genuine conflicts.
