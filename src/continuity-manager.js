const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

export function createContinuitySnapshot({ label, notes = "", workflow, nodeId, characterMap = [], propMap = [], storyBible = {}, references = [], prompt = "", segmentId = "MASTER" }) {
  const node = workflow?.[String(nodeId)];
  if (!node || node.class_type !== "FreeVideoGenerate" || !node.inputs) throw new Error("Load a valid FreeVideo API workflow and detect its FreeVideoGenerate node before capturing a snapshot.");
  const generationSettings = clone(node.inputs);
  delete generationSettings.text;
  return {
    id: `continuity-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: String(label || "Continuity checkpoint").trim() || "Continuity checkpoint",
    notes: String(notes || ""),
    segmentId: String(segmentId || "MASTER"),
    createdAt: new Date().toISOString(),
    prompt: String(prompt || ""),
    generationSettings,
    characterMap: clone(characterMap),
    propMap: clone(propMap),
    storyBible: clone(storyBible),
    references: references.map(({ id, name, category, referenceRole, authority, appliesTo, usageNotes }) => ({ id, name, category, referenceRole, authority, appliesTo, usageNotes })),
    workflowNodeId: String(nodeId),
    workflowClass: node.class_type,
  };
}

export function compareGenerationSettings(snapshot, workflow, nodeId) {
  const node = workflow?.[String(nodeId)];
  if (!node?.inputs) throw new Error("The current workflow node could not be read.");
  const current = clone(node.inputs);
  delete current.text;
  const baseline = snapshot?.generationSettings || {};
  const keys = [...new Set([...Object.keys(baseline), ...Object.keys(current)])].sort();
  return keys.filter(key => JSON.stringify(baseline[key]) !== JSON.stringify(current[key])).map(key => ({ key, previous: baseline[key] ?? null, current: current[key] ?? null }));
}

export function validateContinuityPack(pack) {
  if (!pack || pack.format !== "minimax-h3-continuity-pack" || !Array.isArray(pack.snapshots)) throw new Error("This is not a MiniMax H3 continuity pack.");
  if (pack.snapshots.length > 200) throw new Error("The continuity pack contains too many snapshots (maximum 200).");
  return pack.snapshots;
}
