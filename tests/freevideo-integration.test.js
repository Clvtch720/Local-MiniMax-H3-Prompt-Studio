import test from 'node:test';
import assert from 'node:assert/strict';
import { injectPromptIntoApiWorkflow, inspectFreeVideoWorkflow, validateFreeVideoBaseUrl } from '../src/freevideo-integration.js';

const uiWorkflow = {
  nodes: [
    { id: 1, type: 'FreeVideoGenerate', inputs: [{ name: 'text', type: 'STRING' }, { name: 'width', type: 'INT' }] },
    { id: 2, type: 'FreeVideoMedia', inputs: [{ name: 'assets', type: 'STRING' }] }
  ],
  links: [[1, 2, 0, 1, 10, 'FREEVIDEO_MEDIA']]
};
const apiWorkflow = {
  '1': { class_type: 'FreeVideoGenerate', inputs: { text: 'old prompt', width: 1344, height: 768, seconds: 30, seed: 123, media: ['2', 0] } },
  '2': { class_type: 'FreeVideoMedia', inputs: { assets: '[]' } }
};

test('FreeVideo connector only accepts local ComfyUI hosts', () => {
  assert.equal(validateFreeVideoBaseUrl('http://127.0.0.1:8188/'), 'http://127.0.0.1:8188');
  assert.equal(validateFreeVideoBaseUrl('http://localhost:8188'), 'http://localhost:8188');
  assert.throws(() => validateFreeVideoBaseUrl('https://example.com'), /only accepts a ComfyUI service running on this computer/);
});

test('FreeVideo visual workflow detects the native Generate node but is not submit-ready', () => {
  const info = inspectFreeVideoWorkflow(uiWorkflow);
  assert.equal(info.format, 'ui');
  assert.equal(info.canSubmit, false);
  assert.equal(info.nodeId, '1');
  assert.equal(info.inputName, 'text');
  assert.match(info.message, /API-format export/);
});

test('FreeVideo API workflow auto-detects FreeVideoGenerate.text', () => {
  const info = inspectFreeVideoWorkflow(apiWorkflow);
  assert.equal(info.format, 'api');
  assert.equal(info.canSubmit, true);
  assert.equal(info.nodeId, '1');
  assert.equal(info.inputName, 'text');
});

test('FreeVideo prompt injection changes only the text input and preserves generation settings and media links', () => {
  const changed = injectPromptIntoApiWorkflow(apiWorkflow, '1', 'text', 'new prompt');
  assert.equal(changed['1'].inputs.text, 'new prompt');
  assert.equal(changed['1'].inputs.width, 1344);
  assert.equal(changed['1'].inputs.height, 768);
  assert.equal(changed['1'].inputs.seconds, 30);
  assert.equal(changed['1'].inputs.seed, 123);
  assert.deepEqual(changed['1'].inputs.media, ['2', 0]);
  assert.equal(apiWorkflow['1'].inputs.text, 'old prompt');
  assert.throws(() => injectPromptIntoApiWorkflow(apiWorkflow, '99', 'text', 'x'), /Node 99 was not found/);
  assert.throws(() => injectPromptIntoApiWorkflow(apiWorkflow, '1', 'missing', 'x'), /Input 'missing' was not found/);
  assert.throws(() => injectPromptIntoApiWorkflow(apiWorkflow, '2', 'assets', 'x'), /not FreeVideoGenerate/);
  assert.throws(() => injectPromptIntoApiWorkflow(uiWorkflow, '1', 'text', 'x'), /not the visual workflow export/);
});

test('FreeVideo server exposes local connection, submit, history, and guarded workflow mapping', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile(new URL('../server/index.js', import.meta.url), 'utf8');
  const ui = await fs.readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(server, /app\.post\("\/api\/freevideo\/status"/);
  assert.match(server, /app\.post\("\/api\/freevideo\/submit"/);
  assert.match(server, /app\.post\("\/api\/freevideo\/history"/);
  assert.match(server, /inspectFreeVideoWorkflow\(workflow\)/);
  assert.match(ui, /FreeVideoGenerate node/);
  assert.match(ui, /API-format workflow export/);
  assert.match(ui, /Generate this correction with FreeVideo/);
  assert.match(ui, /Refresh status/);
});
