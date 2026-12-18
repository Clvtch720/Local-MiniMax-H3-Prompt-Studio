/** Deterministic scoring for sampled-frame visual output verification. */
export const VIDEO_OUTPUT_RUBRIC = [
  { id: "story_beat_visibility", label: "Story beat visibility", weight: 25 },
  { id: "character_identity", label: "Character identity", weight: 15 },
  { id: "wardrobe_appearance", label: "Wardrobe and appearance", weight: 10 },
  { id: "prop_continuity", label: "Prop continuity", weight: 10 },
  { id: "environment_continuity", label: "Environment continuity", weight: 10 },
  { id: "action_physics", label: "Action and physical continuity", weight: 15 },
  { id: "visual_effects", label: "Visual effects and power cues", weight: 5 },
  { id: "ending_match", label: "Ending and final-state match", weight: 10 }
];
const FACTOR = { pass: 1, partial: 0.5, fail: 0 };
const PENALTY = { critical: 15, high: 8, medium: 4, low: 1 };

export function calculateVideoOutputScore(audit = {}) {
  const incoming = Array.isArray(audit.categories) ? audit.categories : [];
  const byId = new Map(incoming.map(item => [item.id, item]));
  const categories = VIDEO_OUTPUT_RUBRIC.map(rule => {
    const item = byId.get(rule.id);
    let status = Object.hasOwn(FACTOR, item?.status) ? item.status : "fail";
    const issues = Array.isArray(item?.issues) ? item.issues.map(x => String(x).slice(0, 500)).slice(0, 8) : [];
    if (status === "pass" && issues.length) status = "partial";
    return { ...rule, status, earned: rule.weight * FACTOR[status], evidence: String(item?.evidence || "No visual evidence supplied.").slice(0, 1000), issues };
  });
  const findings = (Array.isArray(audit.findings) ? audit.findings : []).slice(0, 40).map(item => ({
    severity: Object.hasOwn(PENALTY, item?.severity) ? item.severity : "medium",
    category: String(item?.category || "visual_review").slice(0, 80),
    issue: String(item?.issue || "Unspecified visual issue.").slice(0, 1000),
    correction: String(item?.correction || "Review the corresponding video section.").slice(0, 1000),
    timestamp: Number.isFinite(Number(item?.timestamp)) ? Number(item.timestamp) : null,
    evidence: String(item?.evidence || "").slice(0, 700)
  }));
  const raw = categories.reduce((sum, item) => sum + item.earned, 0);
  const penalty = findings.reduce((sum, item) => sum + PENALTY[item.severity], 0);
  const score = Math.max(0, Math.min(100, Math.round(raw - penalty)));
  const limitations = Array.isArray(audit.limitations) ? audit.limitations.map(x => String(x).slice(0, 500)).slice(0, 12) : [];
  const passed = score === 100 && categories.every(item => item.status === "pass" && item.issues.length === 0) && findings.length === 0;
  return { score, passed, categories, findings, summary: String(audit.summary || "").slice(0, 2000), limitations, scope: "Sampled-frame visual review only; audio, dialogue accuracy, lip synchronization, and unsampled moments are not verified." };
}
