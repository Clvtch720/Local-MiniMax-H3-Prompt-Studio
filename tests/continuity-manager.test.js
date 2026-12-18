import test from 'node:test';
import assert from 'node:assert/strict';
import { createContinuitySnapshot, compareGenerationSettings, validateContinuityPack } from '../src/continuity-manager.js';

const workflow = { '7': { class_type: 'FreeVideoGenerate', inputs: { text: 'master prompt', width: 1344, height: 768, duration: 30, seed: 42, references: ['3', 0] } } };

test('continuity snapshot captures character, prop, story and references while excluding prompt from settings', () => {
  const snap = createContinuitySnapshot({ label: 'Part 1', workflow, nodeId: '7', characterMap: [{ name: 'Lin Chen' }], propMap: [{ name: 'Jade pendant' }], storyBible: { premise: 'Revenge' }, references: [{ id: 'img1', name: 'Lin Chen ref', category: 'character', dataUrl: 'private' }], prompt: 'approved prompt' });
  assert.equal(snap.generationSettings.width, 1344);
  assert.equal('text' in snap.generationSettings, false);
  assert.equal(snap.characterMap[0].name, 'Lin Chen');
  assert.equal(snap.references[0].id, 'img1');
  assert.equal('dataUrl' in snap.references[0], false);
});

test('settings comparison ignores prompt-only changes and reports generation setting drift', () => {
  const snap = createContinuitySnapshot({ workflow, nodeId: '7' });
  const changed = structuredClone(workflow); changed['7'].inputs.text = 'new prompt'; changed['7'].inputs.seed = 99;
  assert.deepEqual(compareGenerationSettings(snap, changed, '7'), [{ key: 'seed', previous: 42, current: 99 }]);
});

test('invalid packs are rejected and valid packs are accepted', () => {
  assert.throws(() => validateContinuityPack({ snapshots: [] }));
  assert.deepEqual(validateContinuityPack({ format: 'minimax-h3-continuity-pack', snapshots: [] }), []);
  assert.throws(() => validateContinuityPack({ format: 'minimax-h3-continuity-pack', snapshots: Array(201).fill({}) }));
});
