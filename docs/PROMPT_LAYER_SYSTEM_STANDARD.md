# Prompt Layer System Standard (v2.27.0)

## Purpose
Every scene should share one project-wide realism and continuity standard while retaining scene-specific creative direction.

## Prompt layers
1. Global positive: desired live-action realism, identity and wardrobe locks, environment and prop continuity, physically plausible action, skin/material detail, coherent lighting, camera behavior, and source-faithful story execution.
2. Scene positive: scene-specific visual details, action readability, expressions, blocking, prop interaction, and intended result.
3. Generated scene core: model-generated scene action and cinematic direction, grounded in the authored scene and project Story Bible.
4. Global negative: project-wide defects to avoid, including identity drift, anatomy defects, impossible physics, prop errors, environment drift, flicker, warping, text artifacts, and invented story content.
5. Scene negative: scene-specific failure cases.

## Assembly order
The final prompt is assembled in a deterministic order: global positive, scene positive, generated scene core, global negative (when enabled), scene negative, and final consistency rule. The global rules apply to every scene. Scene-level details may refine but must not contradict project canon.

## Important boundaries
- Positive prompts describe desired outcomes; negative prompts identify unwanted outcomes.
- Scene-specific rules do not silently replace global rules.
- Unspecified facts remain unchanged; the generator must not invent story events, dialogue, costume changes, prop transfers, or location changes.
- The prompt system improves instruction consistency but cannot guarantee exact model output. Always inspect generated clips and use the sampled-frame audit.
- The unified prompt is sent through the existing FreeVideo workflow prompt input; generation settings and reference connections remain unchanged.
