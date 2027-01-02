import assert from "node:assert/strict";
import { computeTetrachoricApprox, parseTetrachoricApproxText } from "../src/stats/column/tetrachoric-approx-binary";
assert.equal(parseTetrachoricApproxText("9 1 1 9").ok, true);
const r = computeTetrachoricApprox({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.rTet - Math.cos(Math.PI / 10)) < 1e-12);
assert.equal(computeTetrachoricApprox({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   tetrachoric-approx-binary tests passed");
