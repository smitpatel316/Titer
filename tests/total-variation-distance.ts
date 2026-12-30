import assert from "node:assert/strict";
import { computeTotalVariationDistance, parseTotalVariationText } from "../src/stats/column/total-variation-distance";
const p = parseTotalVariationText("10 20 30 40\n40 30 20 10");
assert.equal(p.ok, true);
const r = computeTotalVariationDistance(p);
assert.equal(r.ok && Math.abs(r.tvDistance - 0.4) < 1e-9 && Math.abs(r.overlap - 0.6) < 1e-9, true);
assert.equal(parseTotalVariationText("1 2\n1 2 3").ok, false);
console.log("ok   total-variation-distance tests passed");
