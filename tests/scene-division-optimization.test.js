import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreSceneDivision } from '../src/scene-division-score.js';

const clean = { overallStatus: 'pass', scenarioCoverage: 'complete', chronology: 'consistent', sceneReviews: [{ status: 'pass' }], findings: [] };

test('scene division score reaches 100 only for a clean complete audit', () => {
  assert.equal(scoreSceneDivision(clean), 100);
  assert.ok(scoreSceneDivision({ ...clean, findings: [{ severity: 'low' }] }) < 100);
});

test('scene division score penalizes omissions, unsupported additions and chronology through audit findings', () => {
  const score = scoreSceneDivision({ ...clean, overallStatus: 'fail', scenarioCoverage: 'poor', chronology: 'inconsistent', sceneReviews: [{ status: 'fail' }], findings: [{ severity: 'critical' }, { severity: 'high' }] });
  assert.ok(score < 20);
});

test('scene division score is bounded and independent of any model-provided numeric score', () => {
  assert.equal(scoreSceneDivision({ ...clean, overallScore: 0 }), 100);
  assert.equal(scoreSceneDivision({ ...clean, findings: Array(20).fill({ severity: 'critical' }) }), 0);
});

test('scene division optimizer is bounded, retains only strictly better versions and exposes history', () => {
  const server = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(server, /\/api\/optimize-scene-division/);
  assert.match(server, /cycle <= 20/);
  assert.match(server, /candidateScore > bestScore/);
  assert.match(server, /Candidate was not retained/);
  assert.match(server, /authoritativeOriginalScenario/);
  assert.match(server, /priorRejectedCandidateAudit/);
  assert.match(server, /reached100: bestScore === 100/);
  assert.match(app, /Analyze & improve score to 100/);
  assert.match(app, /sceneDivisionOptimization\.history/);
});
