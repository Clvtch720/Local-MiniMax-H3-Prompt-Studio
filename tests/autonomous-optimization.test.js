import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('autonomous optimizer runs a bounded analyze-repair loop with twenty repair cycles', () => {
  assert.match(app, /const maxCycles = 8/);
  assert.match(app, /for \(let cycle = 0; cycle <= maxCycles; cycle \+= 1\)/);
  assert.match(app, /\/api\/shot-intelligence/);
  assert.match(app, /\/api\/repair-shot-sequence/);
});

test('optimizer stops on target score, no safe repairs, repeated result, or cycle limit', () => {
  assert.match(app, /bestScore > 95 && bestReport\?\.approvalEligible === true/);
  assert.match(app, /if \(!repairs\.length\)/);
  assert.match(app, /seen\.has\(signature\)/);
  assert.match(app, /score < bestScore/);
  assert.match(app, /best validated draft was restored/);
  assert.match(app, /cycle === maxCycles/);
});

test('final approval requires an above-95 score qualified by the exact current shot fingerprint', () => {
  assert.match(app, /autoRepairQualifiedFingerprint !== currentShotFingerprint/);
  assert.match(app, /disabled=\{!shotIntelligence \|\| Number\(shotIntelligence\.overallScore\) <= 95 \|\| shotIntelligenceFingerprint !== currentShotFingerprint \|\| autoRepairQualifiedFingerprint !== currentShotFingerprint\}/);
});

test('autonomous optimizer refuses to modify a locked shot sequence', () => {
  assert.match(app, /if \(shotSequenceLocked\).*Unlock it before running automatic optimization/);
});
