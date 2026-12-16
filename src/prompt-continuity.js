/** Deterministic continuity brief built from authored story and scene data. */
const PLACE_RULES = [
  { match: /\bbedroom\b/i, label: "bedroom", anchors: "the bedroom interior, Alex's bed, and the bedroom door", forbidden: /reception hall|central aisle|raised dais|platform|seated guests|background guests|ceremonial hall/i },
  { match: /\bliving room\b/i, label: "living room", anchors: "the living-room interior, its established furniture, and its entrance", forbidden: /reception hall|central aisle|raised dais|platform|ceremonial hall/i },
  { match: /\boffice\b/i, label: "office", anchors: "the office interior, desk, and office entrance", forbidden: /reception hall|central aisle|raised dais|platform|ceremonial hall/i },
  { match: /\bkitchen\b/i, label: "kitchen", anchors: "the kitchen interior, counters, and kitchen entrance", forbidden: /reception hall|central aisle|raised dais|platform|ceremonial hall/i },
  { match: /\breception hall\b|\bceremonial hall\b/i, label: "reception hall", anchors: "the reception hall, its established aisle, dais, and fixed guest positions", forbidden: null }
];

function environmentLockFor(scene) {
  const location = String(scene.location || "").trim();
  const rule = PLACE_RULES.find(item => item.match.test(location));
  if (!rule) return location ? { scene_id: scene.id ?? null, scene_title: scene.title || "", location, fixed_spatial_anchors: "Use only the spatial anchors explicitly described for this scene.", use_scene_location_as_authority: true } : null;
  return {
    scene_id: scene.id ?? null,
    scene_title: scene.title || "",
    location,
    fixed_spatial_anchors: rule.anchors,
    use_scene_location_as_authority: true
  };
}

export function buildPromptContinuityContext({ scenario = "", scenes = [], timeline = [], spatialMap = {}, activeSceneId = "", summaryText = "", styleOpening = "" } = {}) {
  const orderedScenes = [...(Array.isArray(scenes) ? scenes : [])];
  const sceneText = orderedScenes.map(scene => [scene.title, scene.location, scene.description, scene.props, scene.transition].filter(Boolean).join(". ")).join("\n");
  const shotText = (Array.isArray(timeline) ? timeline : []).map(shot => `${shot.action || ""} ${shot.blocking || ""}`).join("\n");
  const sceneActions = orderedScenes.map(scene => String(scene.description || "").trim()).filter(Boolean);
  const locations = [...new Set(orderedScenes.map(scene => String(scene.location || "").trim()).filter(Boolean))];
  const sceneEnvironmentLocks = orderedScenes.map(environmentLockFor).filter(Boolean);
  const activeScene = orderedScenes.find(scene => String(scene.id) === String(activeSceneId));
  const selectedLock = activeScene ? environmentLockFor(activeScene) : sceneEnvironmentLocks.length === 1 ? sceneEnvironmentLocks[0] : null;
  const mapText = `${spatialMap?.orientation || ""} ${spatialMap?.anchor || ""}`;
  const selectedRule = selectedLock && PLACE_RULES.find(rule => rule.match.test(selectedLock.location));
  const mapConflict = !!(selectedRule?.forbidden && selectedRule.forbidden.test(mapText));
  const summaryConflict = !!(selectedRule?.forbidden && selectedRule.forbidden.test(summaryText));
  const styleOpeningConflict = !!(selectedRule?.forbidden && selectedRule.forbidden.test(styleOpening));
  const sceneActionsNotCovered = sceneActions.filter(action => action && !shotText.toLowerCase().includes(action.toLowerCase()));
  return {
    source_of_truth_order: ["user scenario and authored scene descriptions", "approved shot actions and blocking", "Story Bible and character/prop maps", "global spatial map defaults"],
    authored_scene_locations: locations,
    active_scene_id: activeSceneId || null,
    canonical_environment: selectedLock,
    scene_environment_locks: sceneEnvironmentLocks,
    global_spatial_map_conflicts_with_scene_location: mapConflict,
    scene_summary_conflicts_with_scene_location: summaryConflict,
    style_opening_conflicts_with_scene_location: styleOpeningConflict,
    authored_scene_actions_that_must_not_be_lost: sceneActions,
    scene_action_text_not_verbatim_in_timeline: sceneActionsNotCovered,
    timeline_instruction: "The timeline controls shot count, order, and timing; it must not erase story events explicitly present in the scenario or scene descriptions. Incorporate remaining authored beats into the appropriate existing shot when feasible without adding a shot or inventing an event. If timing makes a beat impossible, state that limitation clearly rather than silently omitting it."
  };
}
