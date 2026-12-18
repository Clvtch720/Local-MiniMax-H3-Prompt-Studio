import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateVideoOutputScore, VIDEO_OUTPUT_RUBRIC } from "../src/video-output-score.js";

const ids = VIDEO_OUTPUT_RUBRIC.map(item => item.id);
const passing = () => ({ categories: ids.map(id => ({ id, status: "pass", evidence: "Visible in sampled frames.", issues: [] })), findings: [] });

test("visual output score uses the eight fixed weighted categories", () => {
  const result = calculateVideoOutputScore(passing());
  assert.equal(result.score, 100);
  assert.equal(result.passed, true);
  assert.equal(result.categories.length, 8);
  assert.match(result.scope, /Sampled-frame visual review only/);
});

test("uncertain and failed visual categories reduce score", () => {
  const audit = passing();
  audit.categories.find(item => item.id === "story_beat_visibility").status = "partial";
  audit.categories.find(item => item.id === "prop_continuity").status = "fail";
  const result = calculateVideoOutputScore(audit);
  assert.equal(result.score, 78);
  assert.equal(result.passed, false);
});

test("a finding blocks 100/100 even when categories claim pass", () => {
  const audit = passing();
  audit.findings = [{ severity: "high", category: "prop", issue: "The pendant is missing.", correction: "Preserve the pendant." }];
  const result = calculateVideoOutputScore(audit);
  assert.equal(result.score, 92);
  assert.equal(result.passed, false);
});

test("missing categories can never produce a false pass", () => {
  const result = calculateVideoOutputScore({ categories: [{ id: ids[0], status: "pass" }], findings: [] });
  assert.ok(result.score < 100);
  assert.equal(result.passed, false);
});

test("server validates sampled frames and calls a vision model with the source and approved prompt", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /app\.post\("\/api\/video\/verify-output"/);
  assert.match(server, /frames\.length < 3 \|\| frames\.length > 12/);
  assert.match(server, /approved_master_prompt/);
  assert.match(server, /images: frameImages/);
  assert.match(server, /calculateVideoOutputScore/);
});

test("UI samples local video frames and clearly discloses visual-only limitations", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function extractVideoFrames/);
  assert.match(app, /async function verifyGeneratedVideo/);
  assert.match(app, /\/api\/video\/verify-output/);
  assert.match(app, /Verify generated video/);
  assert.match(app, /cannot verify dialogue, audio, lip-sync/);
});
