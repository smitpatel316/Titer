import assert from "node:assert/strict";
import { computeHartleyFmaxVariance, parseHartleyGroupsText } from "../src/stats/column/hartley-fmax-variance";

const p = parseHartleyGroupsText("10 11 10 9\n12 11 13 12\n2 10 18 26");
assert.ok(p.ok);
const r = computeHartleyFmaxVariance(p);
assert.ok(r.ok && Math.abs(r.fMax - 160) < 1e-6 && r.pValueUpper < 0.05);
assert.ok(!parseHartleyGroupsText("1 2 3").ok);
assert.ok(!computeHartleyFmaxVariance({ groups: [[5, 5, 5], [1, 2, 3]] }).ok);
console.log("1/1 hartley-fmax-variance tests passed.");
