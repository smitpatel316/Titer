import assert from "node:assert/strict";
import { computeMountfordSim, parseMountfordText } from "../src/stats/column/mountford-sim-calc";
assert.equal(parseMountfordText("10 8 4").ok, true);
const r0 = computeMountfordSim({ a: 10, b: 8, j: 0 });
assert.equal(r0.ok, true); assert.equal(r0.mountfordI, 0);
const r = computeMountfordSim({ a: 10, b: 8, j: 4 });
assert.equal(r.ok, true);
const lhs = Math.exp(r.mountfordI * 10) + Math.exp(r.mountfordI * 8);
const rhs = 1 + Math.exp(r.mountfordI * 14);
assert.ok(Math.abs(lhs - rhs) < 1e-9);
const sub = computeMountfordSim({ a: 5, b: 5, j: 5 }); assert.equal(sub.ok, true); assert.ok(Math.abs(sub.mountfordI - Math.LN2) < 1e-12); // sweep197: subset/identical = ln2, not +Infinity
assert.equal(computeMountfordSim({ a: 5, b: 5, j: 6 }).ok, false);
console.log("ok   mountford-sim-calc tests passed");
