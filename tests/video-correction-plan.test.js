import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('correction planner requires original source, approved prompt, and verified findings', () => {
  assert.match(server, /app\.post\("\/api\/video\/correction-plan"/);
  assert.match(server, /if \(!source \|\| !prompt\)/);
  assert.match(server, /findings\.length < 1 \|\| findings\.length > 40/);
  assert.match(server, /duration <= 0 \|\| duration > 3600/);
});

test('correction planner constrains returned segments to video duration', () => {
  assert.match(server, /Math\.max\(0, Math\.min\(duration, Number\(item\.startSeconds\)\)\)/);
  assert.match(server, /Math\.max\(0, Math\.min\(duration, Number\(item\.endSeconds\)\)\)/);
  assert.match(server, /end <= start/);
});

test('each finding must be accounted for exactly once', () => {
  assert.match(server, /covered\.filter\(id => id === x\.findingId\)\.length !== 1/);
  assert.match(server, /manualReview/);
});

test('UI supports editable segment prompts and copy actions without claiming to render', () => {
  assert.match(app, /Create targeted correction prompts/);
  assert.match(app, /value=\{segment\.replacementPrompt\}/);
  assert.match(app, /Copy this segment prompt/);
  assert.match(app, /Copy all correction prompts/);
  assert.match(app, /does not render video automatically/);
  assert.match(app, /external video generator/);
  assert.match(styles, /\.video-correction-segment/);
});
