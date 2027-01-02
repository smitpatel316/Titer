import assert from "node:assert/strict";
import { computeLivingstonK2, parseLivingstonText } from "../src/stats/column/livingston-k2-rel";
assert.equal(parseLivingstonText("0.8 16 80 76").ok, true);
const r = computeLivingstonK2({ rxx: 0.8, varX: 16, meanX: 80, cutoffC: 76 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.k2 - 0.9) < 1e-12);
assert.equal(computeLivingstonK2({ rxx: 1.5, varX: 16, meanX: 80, cutoffC: 76 }).ok, false);
assert.equal(computeLivingstonK2({ rxx: 0.8, varX: 0, meanX: 80, cutoffC: 76 }).ok, false);
console.log("ok   livingston-k2-rel tests passed");
