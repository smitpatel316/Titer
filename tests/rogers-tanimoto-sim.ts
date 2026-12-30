import assert from "node:assert/strict";
import { computeRogersTanimoto, parseRogersTanimotoText } from "../src/stats/column/rogers-tanimoto-sim";
assert.equal(parseRogersTanimotoText("10 2 2 6").ok, true);
const r = computeRogersTanimoto({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.rtSim - 16 / 24) < 1e-12); assert.ok(Math.abs(r.rtDist - 8 / 24) < 1e-12);
const eq = computeRogersTanimoto({ a: 5, b: 0, c: 0, d: 5 });
assert.equal(eq.ok, true); assert.equal(eq.rtSim, 1);
assert.equal(computeRogersTanimoto({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   rogers-tanimoto-sim tests passed");
