import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateOneShotScore, ONE_SHOT_RUBRIC } from "../src/one-shot-score.js";

const ids = ONE_SHOT_RUBRIC.map(item => item.id);
const allPass = () => ({ categories: ids.map(id => ({ id, status: "pass", evidence: "Directly checked against source.", issues: [] })), findings: [] });

test("one-shot score is calculated locally from the eight weighted rubric categories", () => {
  const result = calculateOneShotScore(allPass());
  assert.equal(result.score, 100);
  assert.equal(result.passed, true);
  assert.equal(result.categories.length, 8);
});

test("partial and failed categories reduce score using fixed weights", () => {
  const audit = allPass();
  audit.categories.find(x => x.id === "source_fidelity").status = "partial";
  audit.categories.find(x => x.id === "dialogue_audio").status = "fail";
  const result = calculateOneShotScore(audit);
  assert.equal(result.score, 85);
  assert.equal(result.passed, false);
});

test("missing categories can never produce a false 100/100", () => {
  const result = calculateOneShotScore({ categories: [{ id: "source_fidelity", status: "pass" }] });
  assert.ok(result.score < 100);
  assert.equal(result.passed, false);
});

test("findings block approval even if all category labels say pass", () => {
  const audit = allPass();
  audit.findings = [{ severity: "high", category: "continuity", issue: "Prop teleports.", correction: "Keep prop in the same hand." }];
  const result = calculateOneShotScore(audit);
  assert.equal(result.score, 88);
  assert.equal(result.passed, false);
});

test("one-shot endpoints are source-first and do not force a 30-second runtime", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /app\.post\("\/api\/one-shot\/generate"/);
  assert.match(server, /app\.post\("\/api\/one-shot\/verify"/);
  assert.match(server, /app\.post\("\/api\/one-shot\/repair"/);
  assert.match(server, /Do not force a 30-second duration/);
  assert.match(server, /The original scenario is the sole authority/);
  assert.match(server, /parsed\.categories\.length !== expected\.length/);
  assert.match(server, /!Array\.isArray\(parsed\.findings\)/);
});

test("UI supports iterative verify and auto-repair with a bounded five-round loop", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function verifyAndAutoRepairOneShot/);
  assert.match(app, /const maxRepairRounds = 5/);
  assert.match(app, /\/api\/one-shot\/verify/);
  assert.match(app, /\/api\/one-shot\/repair/);
  assert.match(app, /Verify & auto-repair to 100\/100/);
  assert.match(app, /oneShotHistory/);
});

test("one-shot generation uses the edited main scenario before stale screenplay drafts", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /function getOneShotSourceScenario\(\)/);
  assert.match(app, /if \(primaryScenario && primaryScenario !== initialScenario\.trim\(\)\) return primaryScenario/);
  assert.match(app, /return screenplayDraft \|\| primaryScenario \|\| fallbackSummary/);
  assert.match(app, /Using \$\{sourceLabel\}/);
});

test("generated master prompt carries the exact original scenario as an authoritative block", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /mandatory_source_use/);
  assert.match(server, /AUTHORITATIVE ORIGINAL SCENARIO — VERBATIM/);
  assert.match(server, /\$\{source\}/);
});

test("one-shot generation does not require every individual scene prompt", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function generateCompleteVideoPrompt()");
  const end = app.indexOf("async function verifyAndAutoRepairOneShot()", start);
  const fn = app.slice(start, end);
  assert.doesNotMatch(fn, /const missing = scenes\.filter/);
  assert.match(fn, /\/api\/one-shot\/generate/);
  assert.match(fn, /originalScenario/);
});

test("server entrypoint passes Node's package-aware syntax check", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const serverPath = fileURLToPath(new URL("../server/index.js", import.meta.url));
  const result = spawnSync(process.execPath, ["--check", serverPath], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});


test("one-shot generation requires global positive, negative, realism, consistency and smoothness sections", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /GLOBAL POSITIVE PROMPT/);
  assert.match(server, /GLOBAL NEGATIVE PROMPT/);
  assert.match(server, /Smoothness rules must preserve action anticipation/);
  assert.match(server, /physically plausible weight\/gravity\/contact/);
});

test("FreeVideo correction submission is blocked until the exact current prompt is approved at 100/100", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /Production is locked\. Verify the current one-shot prompt to 100\/100/);
  assert.match(app, /Approve 100\/100 prompt/);
  assert.match(app, /oneShotApprovedFingerprint !==/);
});


test("semantic verifier audits source-fact ledger and state continuity rather than keyword presence", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /Build a private source-fact ledger/);
  assert.match(server, /Check chronology as state transitions/);
  assert.match(server, /who is where, which hand holds each prop/);
  assert.match(server, /Never award pass solely because headings or keywords exist/);
});

test("verifier checks positive-negative conflicts and camera-motion incompatibilities", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /Check positive\/negative conflicts at the same scope/);
  assert.match(server, /locked-off camera and continuous tracking/);
  assert.match(server, /anticipation\/contact\/follow-through/);
});

test("repair instructions preserve source actions and repair continuity conflicts", () => {
  const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");
  assert.match(server, /Repair chronology as explicit state transitions/);
  assert.match(server, /preserving source-required actions and effects/);
  assert.match(server, /Preserve exact dialogue and speaker attribution/);
});
