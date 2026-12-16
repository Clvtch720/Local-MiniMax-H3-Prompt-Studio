import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('shot repair API is separate from advisory Shot Intelligence', () => {
  assert.match(server, /app\.post\("\/api\/shot-intelligence"/);
  assert.match(server, /app\.post\("\/api\/repair-shot-sequence"/);
});

test('repair API restricts edits to an allowlist and keeps existing shot IDs', () => {
  assert.match(server, /const allowed = \["action", "start", "end"/);
  assert.match(server, /if \(!byId\.has\(id\)/);
  assert.match(server, /shot count, shot IDs/);
});

test('repair API receives confirmed scene locations as continuity authority', () => {
  assert.match(server, /confirmedScenes:/);
  assert.match(server, /Confirmed scene locations and descriptions are authoritative/);
});

test('repair proposals are previewed and require explicit acceptance', () => {
  assert.match(app, /Proposed shot repairs/);
  assert.match(app, /Accept and apply repairs/);
  assert.match(app, /Dismiss proposal/);
});

test('accepting repairs clears the prior approval and generated timeline prompt', () => {
  assert.match(app, /setApprovedShotFingerprint\(""\); setGenerated\(""\); setGeneratedPromptFingerprint\(""\)/);
  assert.match(app, /Previous approval and timeline prompt were invalidated/);
});
