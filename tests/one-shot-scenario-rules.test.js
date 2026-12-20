import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync(new URL("../server/index.js", import.meta.url), "utf8");

test("one-shot generation honors explicit Chinese audio language over source writing language", () => {
  assert.match(server, /explicit language requirements in the scenario override the language in which the scenario was typed/i);
  assert.match(server, /translate English dialogue faithfully into Chinese/i);
  assert.match(server, /No English speech, English voice-over, or English ad-libs/i);
});

test("one-shot generation honors an explicit 600-second runtime without inventing plot", () => {
  assert.match(server, /600 seconds \/ 10 minutes/);
  assert.match(server, /Do not invent plot events or pad with unrelated material/);
});

test("one-shot verification accepts faithful translation when a language requirement overrides source wording", () => {
  assert.match(server, /Explicit language requirements override source-text language/);
  assert.match(server, /reject untranslated English spoken lines when Chinese is required/i);
});
