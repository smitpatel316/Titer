import assert from "node:assert/strict";
import { computeSokalSneath3, parseSokalSneath3Text } from "../src/stats/column/sokal-sneath3-sim";
assert.equal(parseSokalSneath3Text("16 2 2 16").ok, true);
const r = computeSokalSneath3({ a: 16, b: 2, c: 2, d: 16 });
assert.equal(r.ok, true); assert.ok(r.ss3Ratio !== null && Math.abs(r.ss3Ratio - 8) < 1e-12); assert.ok(r.log2MatchRatio !== null && Math.abs(r.log2MatchRatio - 3) < 1e-12);
assert.equal(computeSokalSneath3({ a: 10, b: 0, c: 0, d: 10 }).ok, false);
console.log("ok   sokal-sneath3-sim tests passed");
