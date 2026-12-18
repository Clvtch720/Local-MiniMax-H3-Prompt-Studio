import test from 'node:test';
import assert from 'node:assert/strict';
import { injectPromptIntoApiWorkflow, validateFreeVideoBaseUrl } from '../src/freevideo-integration.js';

test('FreeVideo connector only accepts local ComfyUI hosts', () => {
  assert.equal(validateFreeVideoBaseUrl('http://127.0.0.1:8188/'), 'http://127.0.0.1:8188');
  assert.equal(validateFreeVideoBaseUrl('http://localhost:8188'), 'http://localhost:8188');
  assert.throws(() => validateFreeVideoBaseUrl('https://example.com'), /only accepts a ComfyUI service running on this computer/);
});

test('FreeVideo connector injects a correction prompt into selected API workflow input', () => {
  const workflow = { '12': { class_type: 'CLIPTextEncode', inputs: { text: 'old prompt', clip: ['1', 0] } } };
  const changed = injectPromptIntoApiWorkflow(workflow, '12', 'text', 'new prompt');
  assert.equal(changed['12'].inputs.text, 'new prompt');
  assert.equal(workflow['12'].inputs.text, 'old prompt');
  assert.throws(() => injectPromptIntoApiWorkflow(workflow, '99', 'text', 'x'), /Node 99 was not found/);
  assert.throws(() => injectPromptIntoApiWorkflow(workflow, '12', 'missing', 'x'), /Input 'missing' was not found/);
});

test('FreeVideo server exposes local connection, submit, and history endpoints', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile(new URL('../server/index.js', import.meta.url), 'utf8');
  const ui = await fs.readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(server, /app\.post\("\/api\/freevideo\/status"/);
  assert.match(server, /app\.post\("\/api\/freevideo\/submit"/);
  assert.match(server, /app\.post\("\/api\/freevideo\/history"/);
  assert.match(server, /validateFreeVideoBaseUrl/);
  assert.match(ui, /Export Workflow \(API\)/);
  assert.match(ui, /Generate this correction with FreeVideo/);
  assert.match(ui, /Refresh status/);
});
