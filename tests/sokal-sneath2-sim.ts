import assert from "node:assert/strict";
import { computeSokalSneath2, parseSokalSneath2Text } from "../src/stats/column/sokal-sneath2-sim";
assert.equal(parseSokalSneath2Text("8 2 2 6").ok, true);
const r = computeSokalSneath2({ a: 8, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ss2Sim - 0.875) < 1e-12); assert.ok(Math.abs(r.ss2Dist - 0.125) < 1e-12);
assert.equal(computeSokalSneath2({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   sokal-sneath2-sim tests passed");
