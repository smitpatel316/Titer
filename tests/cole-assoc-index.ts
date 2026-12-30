import assert from "node:assert/strict";
import { computeColeAssoc, parseColeAssocText } from "../src/stats/column/cole-assoc-index";
assert.equal(parseColeAssocText("9 1 1 9").ok, true);
const r = computeColeAssoc({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.coleC7 - 0.8) < 1e-12);
const rNeg = computeColeAssoc({ a: 1, b: 9, c: 9, d: 1 });
assert.equal(rNeg.ok, true); assert.ok(Math.abs(rNeg.coleC7 + 0.8) < 1e-12);
assert.equal(computeColeAssoc({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   cole-assoc-index tests passed");
