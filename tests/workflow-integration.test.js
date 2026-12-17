import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
function bodyOf(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Expected ${name} to exist`);
  const next = app.indexOf('\n  function ', start + 10);
  const nextAsync = app.indexOf('\n  async function ', start + 10);
  const ends = [next, nextAsync].filter(index => index !== -1);
  return app.slice(start, ends.length ? Math.min(...ends) : app.length);
}

test('AI Director checks current scene confirmation before calling its endpoint', () => {
  const fn = bodyOf('runAIDirector');
  assert.match(fn, /if\s*\(!sceneBreakdownConfirmed\)/);
  assert.match(fn, /fetch\("\/api\/auto-direct"/);
});

test('timeline prompt generation uses the shared handoff gate', () => {
  const fn = bodyOf('buildPrompt');
  assert.match(fn, /canUseProductionHandoff\(\{\s*timelineEnabled:\s*includeTimeline,\s*shotLocked:\s*shotSequenceLocked\s*\}\)/);
});

test('all production exports check current shot approval', () => {
  for (const name of ['exportStoryboard', 'exportStoryboardPng', 'exportProductionDossier', 'exportShotListCsv']) {
    assert.match(bodyOf(name), /requireShotApproval\(/, `${name} must require current shot approval`);
  }
});

test('reopening scene review clears both scene confirmation and shot approval', () => {
  const index = app.indexOf('Reopen scene review');
  assert.notEqual(index, -1);
  const handler = app.slice(Math.max(0, index - 500), index + 900);
  assert.match(handler, /setSceneApprovalFingerprint\(""\)/);
  assert.match(handler, /setApprovedShotFingerprint\(""\)/);
});

test('prompt output identifies drafts and stale timeline approval', () => {
  assert.match(app, /DRAFT · NON-TIMELINE PROMPT — NOT AN APPROVED PRODUCTION HANDOFF/);
  assert.match(app, /TIMELINE OUTPUT · APPROVAL STALE — REGENERATE BEFORE HANDOFF/);
  assert.match(app, /USER-EDITED PROMPT — REVIEW BEFORE HANDOFF/);
  assert.match(app, /setGeneratedPromptMode\(\"edited\"\)/);
});

test('manually edited prompt is labeled for human review', () => {
  assert.match(app, /USER-EDITED PROMPT — REVIEW BEFORE HANDOFF/);
  assert.match(app, /setGeneratedPromptMode\("edited"\)/);
});


test('shot approval stays unavailable until the current image bundle has hydrated', () => {
  assert.match(app, /sceneConfirmed:\s*sceneBreakdownConfirmed\s*&&\s*imageBundleReady/);
  assert.match(app, /setImageBundleReady\(true\);\s*hydrated\.current\s*=\s*true/);
});

test('current project draft is stored in IndexedDB with a legacy localStorage fallback', () => {
  assert.match(app, /indexedDB\.open\(IMAGE_DB, 2\)/);
  assert.match(app, /createObjectStore\("drafts"\)/);
  assert.match(app, /saveCurrentDraftRecord\(draft\)/);
  assert.match(app, /readCurrentDraftRecord\(\)/);
  assert.match(app, /localStorage\.getItem\("mh3-current-draft"\)/);
});

test('autosave failures are visible instead of silently swallowed', () => {
  assert.match(app, /Save failed:/);
  assert.match(app, /title=\{persistenceMessage\}/);
});


test('prompt generation sends authored scenes and appends mandatory continuity locks', () => {
  assert.match(app, /prompt_continuity_context:\s*buildPromptContinuityContext/);
  const server = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.match(server, /Mandatory Story & Environment Continuity Locks/);
  assert.match(server, /authored_scene_actions_that_must_not_be_lost/);
  assert.match(server, /scene_environment_locks/);
});

test('script importer normalizes object-valued drafts instead of rendering [object Object]', () => {
  assert.match(app, /function normalizeScriptText\(value\)/);
  assert.match(app, /JSON\.stringify\(value, null, 2\)/);
  assert.match(app, /setScriptDraft\(normalizeScriptText\(d\.scriptDraft\)\)/);
  assert.match(app, /setScriptDraft\(normalizeScriptText\(item\.scriptDraft\)\)/);
  assert.match(app, /const source = normalizeScriptText\(sourceText\)\.trim\(\)/);
});
