import assert from "node:assert/strict";
import { computeHellingerDistance, parseHellingerText } from "../src/stats/column/hellinger-distance-calc";

const p = parseHellingerText("10 20 30 40\n40 30 20 10");
assert.equal(p.ok, true);
const r = computeHellingerDistance(p);
assert.equal(r.ok, true);
assert.ok(r.hellinger > 0.25 && r.hellinger < 0.45);
assert.ok(r.tvLower <= r.tvUpper);
assert.equal(parseHellingerText("1 2\n1 2 3").ok, false);
console.log("ok   hellinger-distance-calc tests passed");
