import assert from "node:assert/strict";
import { computeHerfindahlHhi, parseHhiValuesText } from "../src/stats/column/herfindahl-hhi-conc";

// Equal shares [10,10,10,10] => HHI = 0.25 (2500), H* = 0, Neff = 4
const eq = computeHerfindahlHhi({ values: [10, 10, 10, 10] });
assert.equal(eq.ok, true);
if (eq.ok) {
  assert.ok(Math.abs(eq.hhiUnit - 0.25) < 1e-12);
  assert.ok(Math.abs(eq.normalizedHStar) < 1e-12);
  assert.ok(Math.abs(eq.effectiveEntities - 4) < 1e-12);
  assert.equal(eq.tableData.columns.length, 3);
}

// Pure monopoly [100, 0, 0] => HHI = 1 (10000), H* = 1, Neff = 1
const mono = computeHerfindahlHhi({ values: [100, 0, 0] });
assert.equal(mono.ok, true);
if (mono.ok) {
  assert.ok(Math.abs(mono.hhiUnit - 1) < 1e-12);
  assert.ok(Math.abs(mono.normalizedHStar - 1) < 1e-12);
}

// Overflow-safe extreme scale
const huge = computeHerfindahlHhi({ values: [1e305, 1e305] });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.hhiUnit - 0.5) < 1e-12);

assert.equal(computeHerfindahlHhi({ values: [0, 0] }).ok, false);
assert.equal(parseHhiValuesText("50").ok, false);
console.log("ok   herfindahl-hhi-conc tests passed");
