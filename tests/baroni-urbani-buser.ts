import assert from "node:assert/strict";
import { computeBubSim, parseBubText } from "../src/stats/column/baroni-urbani-buser";
assert.equal(parseBubText("10 2 2 6").ok, true);
const r = computeBubSim({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true);
const rad = Math.sqrt(60);
assert.ok(Math.abs(r.bubSim - (10 + rad) / (14 + rad)) < 1e-12);
assert.equal(computeBubSim({ a: 0, b: 0, c: 0, d: 5 }).ok, false);
console.log("ok   baroni-urbani-buser tests passed");
