/**
 * Pure workflow rules shared by the UI and automated tests.
 * These are client-side workflow safeguards, not security boundaries.
 */
export function createSceneFingerprint({ scenario = "", scriptDraft = "", scenes = [] } = {}) {
  return JSON.stringify({ scenario, scriptDraft, scenes });
}

export function isSceneBreakdownConfirmed({ scenario = "", scriptDraft = "", scenes = [], approvedFingerprint = "" } = {}) {
  if (!Array.isArray(scenes) || scenes.length === 0 || !approvedFingerprint) return false;
  return approvedFingerprint === createSceneFingerprint({ scenario, scriptDraft, scenes });
}

export function createShotFingerprint({
  scenario = "", scriptDraft = "", duration = 0, timeline = [], scenes = [],
  characterMap = [], propMap = [], spatialMap = {}, storyBible = {}, references = []
} = {}) {
  return JSON.stringify({
    scenario, scriptDraft, duration, timeline, scenes, characterMap, propMap, spatialMap, storyBible,
    references: references.map((image) => ({
      id: image.id, uid: image.uid, name: image.name, category: image.category,
      referenceRole: image.referenceRole, authority: image.authority, appliesTo: image.appliesTo,
      usageNotes: image.usageNotes, sequence: image.sequence,
      fileName: image.file?.name || image.name || "", fileSize: image.file?.size ?? null,
      fileType: image.file?.type || ""
    }))
  });
}

export function validateShotSequence({ timeline = [], duration = 0 } = {}) {
  const issues = [];
  if (!Array.isArray(timeline) || timeline.length === 0) return ["Add at least one shot before approval."];
  timeline.forEach((shot, index) => {
    const start = Number(shot.start), end = Number(shot.end);
    if (!String(shot.action || "").trim()) issues.push(`Shot ${index + 1} needs an action description.`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      issues.push(`Shot ${index + 1} has invalid start/end timing.`);
    }
    if (Number.isFinite(end) && end > Number(duration)) {
      issues.push(`Shot ${index + 1} ends beyond the ${duration}s project duration.`);
    }
    if (index > 0 && Number.isFinite(start) && start < Number(timeline[index - 1].start)) {
      issues.push("The shot list order is not chronological. Reorder the shots before approval.");
    }
  });
  return [...new Set(issues)];
}

export function isShotSequenceLocked({ timeline = [], sceneConfirmed = false, approvedFingerprint = "", currentFingerprint = "" } = {}) {
  return Array.isArray(timeline) && timeline.length > 0 && !!sceneConfirmed &&
    !!approvedFingerprint && approvedFingerprint === currentFingerprint;
}

export function canUseProductionHandoff({ timelineEnabled = true, shotLocked = false } = {}) {
  return !timelineEnabled || !!shotLocked;
}

export function isSceneAuditEligible({ audit = null, currentFingerprint = "" } = {}) {
  if (!audit || !currentFingerprint || audit.fingerprint !== currentFingerprint) return false;
  if (audit.overallStatus === "fail") return false;
  return !(Array.isArray(audit.findings) && audit.findings.some((finding) => finding.severity === "critical" || finding.severity === "high"));
}
