import assert from "node:assert/strict";
import { computeSokalSneath4, parseSokalSneath4Text } from "../src/stats/column/sokal-sneath4-sim";
assert.equal(parseSokalSneath4Text("9 1 1 9").ok, true);
const r = computeSokalSneath4({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ss4Sim - 0.9) < 1e-12); assert.ok(Math.abs(r.ss4Dist - 0.1) < 1e-12);
assert.equal(computeSokalSneath4({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   sokal-sneath4-sim tests passed");
