/// <reference types="node" />
// Sweep 142 pins (plate/wiring): window 23729c29..87ad73cb.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { detectPlateGrid } from "../../src/lib/plate-reader";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

// 4 well columns: MIN_PLATE_COLUMNS is 4, so a 3-column fixture is
// not a plate at all and extraGrids would read 0 either way.
const plate = (extra: string[][]) => [
  ["", "1", "2", "3", "4"],
  ["A", "1", "2", "3", "4"], ["B", "4", "5", "6", "7"], ["C", "7", "8", "9", "10"],
  ...extra,
];

await test("a header+row-A footer fragment is not a second plate", () => {
  assert.equal(detectPlateGrid(plate([["", "1", "2", "3", "4"], ["A", "1", "2", "3", "4"]])).extraGrids, 0);
});

await test("a real second plate still counts", () => {
  assert.equal(detectPlateGrid(plate([
    ["", "1", "2", "3", "4"], ["A", "1", "2", "3", "4"], ["B", "4", "5", "6", "7"], ["C", "7", "8", "9", "10"],
  ])).extraGrids, 1);
});

await test("sweep142 pins are wired into npm test and the scoped gate", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts.test.includes("npm run test:sweep142"));
  assert.ok(pkg.scripts["test:sweep142"].includes("tests/sweep142/flow.ts"));
  assert.ok(read("scripts/scoped-gate.mjs").includes('["sweep142", [npm, "run", "test:sweep142"]]'));
});

await test("ICC blank-bound note does not hide a computed bound", () => {
  assert.ok(!read("src/stats/column/icc.ts").includes("only the point value is reported"));
});

console.log(`sweep142 test-infra: ${passed} passed`);
