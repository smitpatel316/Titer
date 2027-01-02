import assert from "node:assert/strict";
import { computeTuckerCongruence, parseTuckerPairsText } from "../src/stats/column/tucker-congruence-phi";

const identical = computeTuckerCongruence({ x: [0.8, 0.6, -0.2, 0.4], y: [1.6, 1.2, -0.4, 0.8] });
assert.equal(identical.ok, true);
if (identical.ok) {
  assert.ok(Math.abs(identical.phi - 1) < 1e-12);
  assert.equal(identical.n, 4);
  assert.equal(identical.tableData.columns.length, 3);
}

const reflected = computeTuckerCongruence({ x: [0.8, 0.6], y: [-0.8, -0.6] });
assert.equal(reflected.ok, true);
if (reflected.ok) {
  assert.ok(Math.abs(reflected.phi + 1) < 1e-12);
  assert.ok(Math.abs(reflected.absPhi - 1) < 1e-12);
}

// Overflow-safe extreme magnitude
const huge = computeTuckerCongruence({ x: [1e200, 2e200], y: [1e200, 2e200] });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.phi - 1) < 1e-12);

assert.equal(computeTuckerCongruence({ x: [0, 0], y: [1, 2] }).ok, false);
assert.equal(parseTuckerPairsText("0.5").ok, false);
console.log("ok   tucker-congruence-phi tests passed");
