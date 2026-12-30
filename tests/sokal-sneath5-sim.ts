import assert from "node:assert/strict";
import { computeSokalSneath5, parseSokalSneath5Text } from "../src/stats/column/sokal-sneath5-sim";
assert.equal(parseSokalSneath5Text("9 1 1 9").ok, true);
const r = computeSokalSneath5({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ss5Sim - 0.81) < 1e-12); assert.ok(Math.abs(r.ss5Dist - 0.19) < 1e-12);
assert.equal(computeSokalSneath5({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   sokal-sneath5-sim tests passed");
