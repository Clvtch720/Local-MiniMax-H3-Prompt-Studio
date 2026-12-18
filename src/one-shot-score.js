/**
 * Deterministic score calculation for the one-shot prompt verification workflow.
 * The model supplies evidence-based status labels; this module alone calculates points.
 */
export const ONE_SHOT_RUBRIC = [
  { id: "source_fidelity", label: "Original scenario fidelity", weight: 20 },
  { id: "character_consistency", label: "Character identity and wardrobe", weight: 15 },
  { id: "chronology_actions", label: "Action and chronological continuity", weight: 15 },
  { id: "environment_props", label: "Environment and prop continuity", weight: 15 },
  { id: "camera_direction", label: "Camera and cinematic direction", weight: 10 },
  { id: "timing_transitions", label: "Timing and transitions", weight: 10 },
  { id: "dialogue_audio", label: "Dialogue and audio", weight: 5 },
  { id: "h3_suitability", label: "MiniMax H3 prompt suitability", weight: 10 }
];

const STATUS_FACTOR = { pass: 1, partial: 0.5, fail: 0 };

export function calculateOneShotScore(audit = {}) {
  const incoming = Array.isArray(audit.categories) ? audit.categories : [];
  const byId = new Map(incoming.map(item => [item.id, item]));
  const categories = ONE_SHOT_RUBRIC.map(rule => {
    const result = byId.get(rule.id);
    let status = Object.hasOwn(STATUS_FACTOR, result?.status) ? result.status : "fail";
    const issues = Array.isArray(result?.issues) ? result.issues.map(x => String(x).slice(0, 500)).slice(0, 8) : [];
    if (status === "pass" && issues.length) status = "partial";
    const earned = rule.weight * STATUS_FACTOR[status];
    return {
      ...rule,
      status,
      earned,
      evidence: String(result?.evidence || "No supporting evidence supplied.").slice(0, 1200),
      issues
    };
  });
  const findings = Array.isArray(audit.findings) ? audit.findings.slice(0, 40).map(item => ({
    severity: ["critical", "high", "medium", "low"].includes(item.severity) ? item.severity : "medium",
    category: String(item.category || "general").slice(0, 80),
    issue: String(item.issue || "").slice(0, 1000),
    correction: String(item.correction || "").slice(0, 1000),
    sourceEvidence: String(item.sourceEvidence || "").slice(0, 1000)
  })) : [];
  const findingPenalty = findings.reduce((sum, item) => sum + ({ critical: 20, high: 12, medium: 6, low: 2 }[item.severity]), 0);
  const score = Math.max(0, Math.round(categories.reduce((sum, item) => sum + item.earned, 0) - findingPenalty));
  return {
    score,
    passed: score === 100 && categories.every(item => item.status === "pass" && item.issues.length === 0) && findings.length === 0,
    categories,
    findings,
    summary: String(audit.summary || "").slice(0, 2000),
    limitations: Array.isArray(audit.limitations) ? audit.limitations.map(x => String(x).slice(0, 500)).slice(0, 12) : []
  };
}
