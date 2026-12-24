/// <reference types="node" />
// Sweep 144 pins (test-infra): window 87ad73cb..fd4c2e1f.
// Run: node --import tsx tests/sweep144/test-infra.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs script, no types
import { findUnpinned } from "../../scripts/coverage-diff.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

test("coverage-diff reports unpinned Rust surface", () => {
  assert.deepEqual(findUnpinned(["src-tauri/src/never-pinned.rs"], []), ["src-tauri/src/never-pinned.rs"]);
  assert.deepEqual(findUnpinned(["src-tauri/src/backup.rs"], ["readFileSync('src-tauri/src/backup.rs')"]), []);
});

test("CITATION.cff date rolled (not 2.17.0's 2026-12-23, >= 2026-12-24, valid calendar date)", () => {
  // Sweep 167: 2.17.0 merged 2026-12-23 carrying 2.16.0's date;
  // renaming the version without rolling the date must fail.
  // Sweep 170: rolled to match track9 for 2.18.0 — this duplicate
  // was weaker (it still allowed 2026-12-23).
  const cff = read("CITATION.cff");
  const version = (JSON.parse(read("package.json")) as { version: string }).version;
  assert.ok(cff.includes(`version: ${version}`), "CITATION version must match package.json");
  const cffDate = cff.match(/^date-released: (\d{4}-\d{2}-\d{2})$/m)?.[1];
  assert.ok(cffDate !== undefined, "CITATION.cff must carry a date-released");
  assert.notEqual(cffDate, "2026-12-23", "must not be the previous (2.17.0) release date");
  assert.ok(cffDate >= "2026-12-24", "must be on/after the 2.18.0 publish date");
  const parsed = Date.parse(`${cffDate}T00:00:00Z`);
  assert.ok(
    !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === cffDate,
    "date-released must be a valid calendar date",
  );
});

test("plane32 marker-values pin is not vacuous", () => {
  const pin = read("tests/plane32/backup-session-gate.ts");
  assert.ok(!pin.includes('|| gate.includes("never values")'));
  assert.ok(pin.includes("ssh_markers_present: &[&str]"));
});

test("sweep144 suite is wired into test chain and scoped gate", () => {
  assert.ok(read("package.json").includes('"test:sweep144"'));
  assert.ok(read("scripts/scoped-gate.mjs").includes('"sweep144"'));
});

console.log(`sweep144 test-infra: ${passed} passed`);
