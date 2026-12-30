import assert from "node:assert/strict";
import { computeClsiEp30CommutableCal, parseStrictFinite } from "../src/stats/column/clsi-ep30-commutable-cal";

assert.equal(parseStrictFinite("100"), 100);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp30CommutableCal({
  calTarget: 100,
  calMeasured: 101.2,
  predFromPatients: 100.5,
  uCal: 0.4,
  allowableBias: 2.0,
});
assert.ok(
  r.ok &&
    Math.abs(r.matrixBias - 0.7) < 1e-9 &&
    Math.abs(r.totalBias - 1.2) < 1e-9 &&
    Math.abs(r.expandedU - 0.8) < 1e-9 &&
    r.commutable &&
    r.strictPass,
);
const fail = computeClsiEp30CommutableCal({
  calTarget: 100,
  calMeasured: 104,
  predFromPatients: 100,
  uCal: 0.4,
  allowableBias: 2.0,
});
assert.ok(fail.ok && !fail.commutable && fail.verdict === "NON-COMMUTABLE");
assert.ok(!computeClsiEp30CommutableCal({ calTarget: 100, calMeasured: 100, predFromPatients: 100, uCal: -1, allowableBias: 2 }).ok);
assert.ok(!computeClsiEp30CommutableCal({ calTarget: 100, calMeasured: 100, predFromPatients: 100, uCal: 0.4, allowableBias: 0 }).ok);
console.log("1/1 clsi-ep30-commutable-cal tests passed.");
