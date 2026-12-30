import assert from "node:assert/strict";
import { computeMantelHaenszelBreslowDay, parseStrata2x2Text } from "../src/stats/contingency/mantel-haenszel-breslow-day";

const parsed = parseStrata2x2Text("Center1 12 8 6 14\nCenter2 18 12 9 21\nCenter3 10 15 12 5");
assert.ok(parsed.ok && parsed.strata.length === 3);
const r = computeMantelHaenszelBreslowDay({ strata: parsed.strata });
assert.ok(r.ok && r.kStrata === 3 && r.df === 2 && r.bdChi2 >= r.taroneChi2 && r.pValue >= 0 && r.pValue <= 1);
assert.ok(r.taronePValue < 0.05 && !r.homogeneous);

const hom = computeMantelHaenszelBreslowDay({
  strata: [
    { a: 10, b: 10, c: 5, d: 15 },
    { a: 20, b: 20, c: 10, d: 30 },
  ],
});
assert.ok(hom.ok && hom.bdChi2 < 1e-6 && hom.pValue > 0.99 && hom.homogeneous);
assert.ok(!parseStrata2x2Text("10 10 5 15").ok);
assert.ok(!parseStrata2x2Text("NaN 10 5 15\n10 10 5 15").ok);
assert.ok(!parseStrata2x2Text("10.5 10 5 15\n10 10 5 15").ok);
console.log("1/1 mantel-haenszel-breslow-day tests passed.");
