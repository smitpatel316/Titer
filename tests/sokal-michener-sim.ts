import assert from "node:assert/strict";
import { computeSokalMichener, parseSokalMichenerText } from "../src/stats/column/sokal-michener-sim";
assert.equal(parseSokalMichenerText("10 2 2 6").ok, true);
const r = computeSokalMichener({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.smSim - 0.8) < 1e-12); assert.ok(Math.abs(r.hammingDist - 0.2) < 1e-12);
assert.equal(computeSokalMichener({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   sokal-michener-sim tests passed");
