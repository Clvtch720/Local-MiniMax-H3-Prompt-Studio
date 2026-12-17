import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSceneFingerprint, isSceneBreakdownConfirmed, isSceneAuditEligible, createShotFingerprint,
  validateShotSequence, isShotSequenceLocked, canUseProductionHandoff
} from '../src/workflow-gates.js';

const scenes = [{ id: 's1', title: 'Arrival', description: 'A guest enters.' }];
const validShots = [
  { id: 'sh1', start: 0, end: 2, action: 'Establish the hall.' },
  { id: 'sh2', start: 2, end: 4, action: 'The guest enters.' }
];

test('scene confirmation is required and bound to exact source and scene data', () => {
  const approvedFingerprint = createSceneFingerprint({ scenario: 'Story', scriptDraft: 'Script', scenes });
  assert.equal(isSceneBreakdownConfirmed({ scenario: 'Story', scriptDraft: 'Script', scenes, approvedFingerprint }), true);
  assert.equal(isSceneBreakdownConfirmed({ scenario: 'Changed', scriptDraft: 'Script', scenes, approvedFingerprint }), false);
  assert.equal(isSceneBreakdownConfirmed({ scenario: 'Story', scriptDraft: 'Script', scenes: [], approvedFingerprint }), false);
});

test('shot fingerprint changes when protected production data changes', () => {
  const base = { scenario: 'Story', scriptDraft: 'Script', duration: 8, timeline: validShots, scenes };
  const fingerprint = createShotFingerprint(base);
  assert.equal(createShotFingerprint(base), fingerprint);
  assert.notEqual(createShotFingerprint({ ...base, duration: 10 }), fingerprint);
  assert.notEqual(createShotFingerprint({ ...base, timeline: [...validShots, { id: 'sh3', start: 4, end: 6, action: 'Exit.' }] }), fingerprint);
  assert.notEqual(createShotFingerprint({ ...base, scenes: [{ ...scenes[0], description: 'Changed action.' }] }), fingerprint);
});

test('reference metadata and replacement file identity invalidate shot approval', () => {
  const base = { timeline: validShots, scenes, references: [{ id: 'R1', uid: 'u1', name: 'Hero', authority: 'Primary authority', file: { name: 'hero.png', size: 100, type: 'image/png', lastModified: 10 } }] };
  const fingerprint = createShotFingerprint(base);
  assert.notEqual(createShotFingerprint({ ...base, references: [{ ...base.references[0], authority: 'Inspiration only' }] }), fingerprint);
  assert.notEqual(createShotFingerprint({ ...base, references: [{ ...base.references[0], uid: 'u2' }] }), fingerprint);
  assert.notEqual(createShotFingerprint({ ...base, references: [{ ...base.references[0], file: { ...base.references[0].file, size: 101 } }] }), fingerprint);
});

test('shot approval rejects missing action and invalid or out-of-range timing', () => {
  assert.deepEqual(validateShotSequence({ timeline: validShots, duration: 8 }), []);
  assert.ok(validateShotSequence({ timeline: [{ start: 0, end: 2, action: '' }], duration: 8 }).some(x => x.includes('action')));
  assert.ok(validateShotSequence({ timeline: [{ start: -1, end: 0, action: 'Bad timing' }], duration: 8 }).some(x => x.includes('invalid')));
  assert.ok(validateShotSequence({ timeline: [{ start: 0, end: 9, action: 'Too long' }], duration: 8 }).some(x => x.includes('beyond')));
});

test('shot approval rejects non-chronological list order', () => {
  const reversed = [validShots[1], validShots[0]];
  assert.ok(validateShotSequence({ timeline: reversed, duration: 8 }).some(x => x.includes('chronological')));
});

test('shot lock requires confirmed scenes and an exact current fingerprint', () => {
  const common = { timeline: validShots, approvedFingerprint: 'same', currentFingerprint: 'same' };
  assert.equal(isShotSequenceLocked({ ...common, sceneConfirmed: true }), true);
  assert.equal(isShotSequenceLocked({ ...common, sceneConfirmed: false }), false);
  assert.equal(isShotSequenceLocked({ ...common, currentFingerprint: 'stale', sceneConfirmed: true }), false);
  assert.equal(isShotSequenceLocked({ ...common, timeline: [], sceneConfirmed: true }), false);
});

test('timeline handoff is blocked until locked; explicitly non-timeline output remains a draft path', () => {
  assert.equal(canUseProductionHandoff({ timelineEnabled: true, shotLocked: false }), false);
  assert.equal(canUseProductionHandoff({ timelineEnabled: true, shotLocked: true }), true);
  assert.equal(canUseProductionHandoff({ timelineEnabled: false, shotLocked: false }), true);
});


test('scene confirmation requires a fresh suitability audit without high-severity blockers', () => {
  const fingerprint = createSceneFingerprint({ scenario: 'Story', scriptDraft: '', scenes });
  const clean = { fingerprint, overallStatus: 'pass', findings: [] };
  assert.equal(isSceneAuditEligible({ audit: clean, currentFingerprint: fingerprint }), true);
  assert.equal(isSceneAuditEligible({ audit: clean, currentFingerprint: 'changed' }), false);
  assert.equal(isSceneAuditEligible({ audit: { ...clean, overallStatus: 'fail' }, currentFingerprint: fingerprint }), false);
  assert.equal(isSceneAuditEligible({ audit: { ...clean, findings: [{ severity: 'high' }] }, currentFingerprint: fingerprint }), false);
  assert.equal(isSceneAuditEligible({ audit: { ...clean, findings: [{ severity: 'medium' }] }, currentFingerprint: fingerprint }), true);
});
