/**
 * Transparent, rule-weighted production readiness score.
 * AI score is retained separately as advisory; it never controls approval by itself.
 */
export function calculateReadinessScore({ shots = [], duration = 8, findings = [] } = {}) {
  const safeShots = Array.isArray(shots) ? shots : [];
  const safeFindings = Array.isArray(findings) ? findings : [];
  let deductions = 0;
  const checks = [];
  const add = (label, penalty) => { deductions += penalty; checks.push({ label, penalty }); };

  if (!safeShots.length) add("No shots in sequence", 100);
  const maxDuration = Number(duration) > 0 ? Number(duration) : 8;
  const sorted = [...safeShots].sort((a, b) => Number(a.start) - Number(b.start));
  if (sorted.length && Number(sorted[0].start) > 0.05) add("Sequence does not begin at 0 seconds", 5);
  if (sorted.length && Math.abs(Number(sorted[sorted.length - 1].end) - maxDuration) > 0.05) add("Sequence does not cover the full target duration", 5);
  sorted.forEach((shot, index) => {
    const start = Number(shot.start), end = Number(shot.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > maxDuration) add(`Shot ${index + 1}: invalid time range`, 20);
    if (!String(shot.action || "").trim()) add(`Shot ${index + 1}: missing action`, 5);
    if (!String(shot.framing || "").trim()) add(`Shot ${index + 1}: missing framing`, 2);
    if (!String(shot.cameraAngle || "").trim()) add(`Shot ${index + 1}: missing camera angle`, 2);
    if (!String(shot.cameraMove || "").trim()) add(`Shot ${index + 1}: missing camera movement`, 2);
    if (!String(shot.coverageRole || "").trim()) add(`Shot ${index + 1}: missing coverage role`, 2);
    if (!String(shot.blocking || "").trim()) add(`Shot ${index + 1}: missing blocking`, 2);
    if (index > 0) {
      const previous = sorted[index - 1];
      const gap = start - Number(previous.end);
      if (gap > 0.05) add(`Gap before shot ${index + 1}`, 5);
      else if (gap < -0.05) add(`Overlap before shot ${index + 1}`, 5);
    }
  });

  safeFindings.forEach((finding) => {
    const severity = String(finding?.severity || "low").toLowerCase();
    add(`AI finding: ${String(finding?.title || finding?.category || "Review item")}`, severity === "high" ? 20 : severity === "medium" ? 10 : 5);
  });

  const score = Math.max(0, Math.min(100, 100 - deductions));
  const blockingFindings = safeFindings.filter(f => ["high", "medium"].includes(String(f?.severity || "low").toLowerCase()));
  return {
    score,
    eligible: score > 95 && blockingFindings.length === 0 && checks.length === 0,
    checks,
    blockingFindings: blockingFindings.length
  };
}
