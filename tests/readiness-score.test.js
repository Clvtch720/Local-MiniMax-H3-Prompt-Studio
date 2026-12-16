import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReadinessScore } from '../src/readiness-score.js';

const completeShots = [
  { id: '1', start: 0, end: 2, action: 'Alex sits and hears a knock', framing: 'Wide', cameraAngle: 'Eye-level', cameraMove: 'Static', coverageRole: 'Establishing', blocking: 'Alex sits on bed' },
  { id: '2', start: 2, end: 4, action: 'Alex turns toward the door', framing: 'Medium', cameraAngle: 'Eye-level', cameraMove: 'Static', coverageRole: 'Reaction', blocking: 'Alex turns toward door' }
];

test('complete sequence with no findings reaches 100 and qualifies', () => {
  const result = calculateReadinessScore({ shots: completeShots, duration: 4, findings: [] });
  assert.equal(result.score, 100);
  assert.equal(result.eligible, true);
});

test('one low-severity finding prevents crossing the strict above-95 threshold', () => {
  const result = calculateReadinessScore({ shots: completeShots, duration: 4, findings: [{ severity: 'low', title: 'Minor pacing overlap' }] });
  assert.equal(result.score, 95);
  assert.equal(result.eligible, false);
});

test('medium and high findings receive stronger deductions and block approval', () => {
  const result = calculateReadinessScore({ shots: completeShots, duration: 4, findings: [{ severity: 'medium', title: 'Missing coverage' }, { severity: 'high', title: 'Continuity contradiction' }] });
  assert.equal(result.score, 70);
  assert.equal(result.eligible, false);
});

test('structural timing gaps and missing camera fields are visible and deducted', () => {
  const result = calculateReadinessScore({ shots: [{ ...completeShots[0], end: 1.5, cameraMove: '' }, { ...completeShots[1], start: 2.2, cameraAngle: '' }], duration: 4, findings: [] });
  assert.equal(result.eligible, false);
  assert.ok(result.checks.some(x => x.label.includes('Gap before shot 2')));
  assert.ok(result.checks.some(x => x.label.includes('missing camera movement')));
});
