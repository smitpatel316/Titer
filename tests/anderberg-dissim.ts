import assert from "node:assert/strict";
import { computeAnderbergDissim, parseAnderbergDissimText } from "../src/stats/column/anderberg-dissim";
assert.equal(parseAnderbergDissimText("12 2 2").ok, true);
const r = computeAnderbergDissim({ a: 12, b: 2, c: 2 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.andSim - 0.6) < 1e-12); assert.ok(Math.abs(r.andDist - 0.4) < 1e-12);
assert.equal(computeAnderbergDissim({ a: 0, b: 0, c: 0 }).ok, false);
console.log("ok   anderberg-dissim tests passed");
