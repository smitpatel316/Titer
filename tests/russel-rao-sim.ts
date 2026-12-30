import assert from "node:assert/strict";
import { computeRusselRao, parseRusselRaoText } from "../src/stats/column/russel-rao-sim";
assert.equal(parseRusselRaoText("10 2 2 6").ok, true);
const r = computeRusselRao({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.rrSim - 0.5) < 1e-12); assert.ok(Math.abs(r.rrDist - 0.5) < 1e-12);
const z = computeRusselRao({ a: 0, b: 2, c: 3, d: 5 });
assert.equal(z.ok, true); assert.equal(z.rrSim, 0);
assert.equal(computeRusselRao({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   russel-rao-sim tests passed");
