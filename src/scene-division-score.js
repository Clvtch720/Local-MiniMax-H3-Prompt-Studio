/**
 * Transparent scene-division rubric. The numeric score is computed locally from
 * structured audit classifications; Ollama never supplies a numeric score.
 * Audit judgments are still AI-assisted and should be reviewed by the user.
 */
export function scoreSceneDivision(audit = {}) {
  let score = 100;
  const findings = Array.isArray(audit.findings) ? audit.findings : [];
  const penalties = { critical: 35, high: 20, medium: 8, low: 3 };
  for (const finding of findings) score -= penalties[finding.severity] ?? 8;
  if (audit.overallStatus === "fail") score -= 15;
  else if (audit.overallStatus === "review") score -= 5;
  if (audit.scenarioCoverage === "poor") score -= 25;
  else if (audit.scenarioCoverage === "partial") score -= 12;
  if (audit.chronology === "inconsistent") score -= 20;
  else if (audit.chronology === "uncertain") score -= 5;
  const reviews = Array.isArray(audit.sceneReviews) ? audit.sceneReviews : [];
  if (reviews.some(review => review.status === "fail")) score -= 10;
  else if (reviews.some(review => review.status === "review")) score -= 4;
  return Math.max(0, Math.min(100, score));
}
