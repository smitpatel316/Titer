import assert from "node:assert/strict";
import { computeLindellRwgStar, parseLindellVarsText } from "../src/stats/column/lindell-rwg-star";

// 5-point scale: sigma_EU^2 = 2, sigma_MV^2 = 4 => minBound = 1 - 4/2 = -1
// Mean item variance = 0.5 across 4 items => r*_WG(4) = 0.75 (unbiased), r_WG(4) = 12/13
const r = computeLindellRwgStar({ itemVariances: [0.5, 0.5, 0.5, 0.5], scalePoints: 5 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.rwgStar - 0.75) < 1e-12);
  assert.ok(Math.abs(r.rwgStarMinBound - -1) < 1e-12);
  assert.ok(Math.abs(r.rwgJClassical - 12 / 13) < 1e-12);
  assert.ok(r.inflationDifference > 0);
  assert.equal(r.tableData.columns.length, 3);
}

// Negative r*_WG allowed when variance exceeds uniform null
const neg = computeLindellRwgStar({ itemVariances: [3.0, 3.0], scalePoints: 5 });
assert.equal(neg.ok, true);
if (neg.ok) assert.ok(Math.abs(neg.rwgStar - -0.5) < 1e-12);

assert.equal(parseLindellVarsText("").ok, false);
assert.equal(computeLindellRwgStar({ itemVariances: [0.5], scalePoints: 1 }).ok, false);
console.log("ok   lindell-rwg-star tests passed");
