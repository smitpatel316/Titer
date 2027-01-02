import assert from "node:assert/strict";
import { computeMosierComposite, parseMosierListText } from "../src/stats/column/mosier-composite-rel";
assert.equal(parseMosierListText("1 1").ok, true);
const r = computeMosierComposite({ weights: [1, 1], variances: [4, 4], reliabilities: [0.8, 0.8], compositeVariance: 16 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.mosierRel - 0.9) < 1e-12);
assert.equal(computeMosierComposite({ weights: [1, 1], variances: [4, 4], reliabilities: [0.8, 0.8], compositeVariance: 0 }).ok, false);
console.log("ok   mosier-composite-rel tests passed");
