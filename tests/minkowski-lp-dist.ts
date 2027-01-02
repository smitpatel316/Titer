import assert from "node:assert/strict";
import { computeMinkowskiLp, parseMinkowskiPairsText } from "../src/stats/column/minkowski-lp-dist";

// Classic 3-4-5 right triangle: L1=7, L2=5, Linf=4, L3=(27+64)^(1/3)=91^(1/3)
const r = computeMinkowskiLp({ x: [0, 0], y: [3, 4], p: 3 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs((r.manhattanL1 as number) - 7) < 1e-12);
  assert.ok(Math.abs((r.euclideanL2 as number) - 5) < 1e-12);
  assert.ok(Math.abs((r.chebyshevLinf as number) - 4) < 1e-12);
  assert.ok(Math.abs((r.minkowskiDist as number) - Math.cbrt(91)) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

// Overflow-safe at 1e200 with high p=50
const huge = computeMinkowskiLp({ x: [0, 0], y: [1e200, 1e200], p: 50 });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Number.isFinite(huge.minkowskiDist) && (huge.minkowskiDist as number) > 1e200);

assert.equal(computeMinkowskiLp({ x: [1, 2], y: [3, 4], p: 0.5 }).ok, false);
assert.equal(parseMinkowskiPairsText("1 2 3").ok, false);
console.log("ok   minkowski-lp-dist tests passed");
