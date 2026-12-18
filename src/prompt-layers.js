export const DEFAULT_GLOBAL_POSITIVE = `Photorealistic live-action cinematic footage, grounded human performances and believable physical presence. Preserve each character's exact identity, facial structure, age appearance, hairstyle, body proportions and established wardrobe across every scene. Maintain stable environment geography, architecture, furniture, lighting direction, time of day, prop design, prop ownership and object state. Use physically plausible anatomy, weight, balance, contact, inertia, gravity, hand-object interaction and cause-and-effect. Natural skin texture with realistic pores and subtle imperfections; detailed but not oversharpened materials; coherent shadows, reflections, depth, exposure and color response. Consistent cinematic lens behavior, motivated camera movement, natural motion cadence and temporal coherence. Every action must be readable, continuous and faithful to the supplied story; preserve exact authored dialogue and do not invent story events.`;

export const DEFAULT_GLOBAL_NEGATIVE = `cartoon, anime, illustration, game-render appearance, plastic or waxy skin, beauty-filter face, excessive smoothing, artificial facial symmetry, identity drift, face morphing, age changes, hairstyle changes, body-shape changes, wardrobe or accessory changes, duplicated or missing characters, merged identities, extra limbs, missing fingers, fused fingers, malformed hands, broken joints, rubber bodies, floating feet, foot sliding, weightless movement, teleportation, impossible acceleration, object clipping, objects passing through hands or bodies, prop duplication, prop disappearance, unexplained prop transfer, inconsistent room layout, changing architecture, shifting furniture, flickering lighting, inconsistent shadows, unstable reflections, exposure pumping, temporal flicker, frame warping, ghosting, jitter, motion smearing, unnatural eye movement, lip-sync errors, random text, subtitles, captions, logos, watermarks, borders, unintended transitions, unsupported visual effects, invented dialogue, invented characters, invented events.`;

export function buildUnifiedScenePrompt({ globalPositive = DEFAULT_GLOBAL_POSITIVE, globalNegative = DEFAULT_GLOBAL_NEGATIVE, scenePositive = "", sceneNegative = "", generatedCore = "", includeGlobalNegative = true } = {}) {
  const clean = value => String(value || "").trim();
  const sections = [
    "GLOBAL POSITIVE — APPLY TO THE ENTIRE PROJECT", clean(globalPositive),
    "SCENE-SPECIFIC POSITIVE — APPLY TO THIS SCENE", clean(scenePositive),
    "GENERATED SCENE ACTION AND CINEMATIC DIRECTION", clean(generatedCore),
    includeGlobalNegative ? "GLOBAL NEGATIVE — NEVER INTRODUCE THESE DEFECTS" : "",
    includeGlobalNegative ? clean(globalNegative) : "",
    "SCENE-SPECIFIC NEGATIVE — AVOID IN THIS SCENE", clean(sceneNegative),
    "FINAL CONSISTENCY AND REALISM RULE", "The global rules apply to every scene. Scene-specific instructions may add detail but must not contradict established character identity, wardrobe, environment geography, prop state, physical realism, or source-story facts. If a detail is unspecified, preserve the established state rather than inventing a change."
  ].filter(Boolean);
  return sections.join("\n\n");
}
