import assert from "node:assert/strict";
import { computeHamannSim, parseHamannText } from "../src/stats/column/hamann-sim-calc";
assert.equal(parseHamannText("10 2 2 6").ok, true);
const r = computeHamannSim({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.hamannH - 0.6) < 1e-12);
const neg = computeHamannSim({ a: 0, b: 5, c: 5, d: 0 });
assert.equal(neg.ok, true); assert.equal(neg.hamannH, -1);
assert.equal(computeHamannSim({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   hamann-sim-calc tests passed");
