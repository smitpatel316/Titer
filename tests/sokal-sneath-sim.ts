import assert from "node:assert/strict";
import { computeSokalSneath, parseSokalSneathText } from "../src/stats/column/sokal-sneath-sim";
assert.equal(parseSokalSneathText("10 2 3").ok, true);
const r = computeSokalSneath({ a: 10, b: 2, c: 3 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ssSim - 10 / 20) < 1e-12); assert.ok(Math.abs(r.ssDist - 0.5) < 1e-12);
assert.equal(computeSokalSneath({ a: 0, b: 0, c: 0 }).ok, false);
console.log("ok   sokal-sneath-sim tests passed");
