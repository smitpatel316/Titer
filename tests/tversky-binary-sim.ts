import assert from "node:assert/strict";
import { computeTverskySim, parseTverskyText } from "../src/stats/column/tversky-binary-sim";
assert.equal(parseTverskyText("18 2 2").ok, true);
const r = computeTverskySim({ a: 18, b: 2, c: 2, alpha: 0.5, beta: 0.5 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.tversky - 0.9) < 1e-12);
assert.equal(computeTverskySim({ a: 0, b: 0, c: 0, alpha: 1, beta: 1 }).ok, false);
assert.equal(computeTverskySim({ a: 5, b: 1, c: 1, alpha: -1, beta: 1 }).ok, false);
console.log("ok   tversky-binary-sim tests passed");
