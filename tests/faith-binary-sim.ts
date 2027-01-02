import assert from "node:assert/strict";
import { computeFaithBinary, parseFaithBinaryText } from "../src/stats/column/faith-binary-sim";
assert.equal(parseFaithBinaryText("12 4 4 12").ok, true);
const r = computeFaithBinary({ a: 12, b: 4, c: 4, d: 12 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.faithSim - 0.5625) < 1e-12); assert.ok(Math.abs(r.faithDist - 0.4375) < 1e-12);
assert.equal(computeFaithBinary({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   faith-binary-sim tests passed");
