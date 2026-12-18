import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GLOBAL_POSITIVE, DEFAULT_GLOBAL_NEGATIVE, buildUnifiedScenePrompt } from '../src/prompt-layers.js';

test('global positive and negative defaults emphasize realism and continuity', () => {
  assert.match(DEFAULT_GLOBAL_POSITIVE, /Photorealistic/);
  assert.match(DEFAULT_GLOBAL_POSITIVE, /physically plausible/);
  assert.match(DEFAULT_GLOBAL_NEGATIVE, /identity drift/);
  assert.match(DEFAULT_GLOBAL_NEGATIVE, /temporal flicker/);
});

test('unified prompt keeps global and scene positive/negative layers separate', () => {
  const prompt = buildUnifiedScenePrompt({ globalPositive: 'GLOBAL POS', globalNegative: 'GLOBAL NEG', scenePositive: 'SCENE POS', sceneNegative: 'SCENE NEG', generatedCore: 'ACTION CORE' });
  for (const value of ['GLOBAL POS', 'GLOBAL NEG', 'SCENE POS', 'SCENE NEG', 'ACTION CORE']) assert.ok(prompt.includes(value));
  assert.ok(prompt.indexOf('GLOBAL POSITIVE') < prompt.indexOf('SCENE-SPECIFIC POSITIVE'));
  assert.ok(prompt.indexOf('SCENE-SPECIFIC POSITIVE') < prompt.indexOf('GENERATED SCENE ACTION'));
});

test('global negative layer can be disabled without removing scene negative rules', () => {
  const prompt = buildUnifiedScenePrompt({ globalNegative: 'GLOBAL NEG', sceneNegative: 'SCENE NEG', includeGlobalNegative: false });
  assert.ok(!prompt.includes('GLOBAL NEG'));
  assert.ok(prompt.includes('SCENE NEG'));
});
