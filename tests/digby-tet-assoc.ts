import assert from "node:assert/strict";
import { computeDigbyTet, parseDigbyTetText } from "../src/stats/column/digby-tet-assoc";
assert.equal(parseDigbyTetText("16 1 1 16").ok, true);
const r = computeDigbyTet({ a: 16, b: 1, c: 1, d: 16 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.digbyH - 63 / 65) < 1e-12);
assert.equal(computeDigbyTet({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   digby-tet-assoc tests passed");
