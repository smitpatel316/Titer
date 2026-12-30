import assert from "node:assert/strict";
import { computeLepageLocationScale, parseTwoGroupText } from "../src/stats/column/lepage-location-scale";

const p = parseTwoGroupText("1 2 3 4 5 6\n10 11 12 13 14 15");
assert.ok(p.ok);
const r = computeLepageLocationScale(p);
assert.ok(r.ok && r.lepageD > 6 && r.pValue < 0.05);

// Scale-only shift (same center, different spread)
const s = computeLepageLocationScale({ x: [4, 5, 5, 5, 6], y: [1, 2, 5, 8, 9] });
assert.ok(s.ok && Math.abs(s.zWilcoxon) < 1e-9 && Math.abs(s.zAnsari) > 1.5);

assert.ok(!parseTwoGroupText("1 2 3").ok);
assert.ok(!parseTwoGroupText("NaN 2 3\n4 5 6").ok);
assert.ok(!computeLepageLocationScale({ x: [5, 5, 5], y: [5, 5, 5] }).ok);
console.log("1/1 lepage-location-scale tests passed.");
