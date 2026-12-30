import assert from "node:assert/strict";
import { computeForbesAssoc, parseForbesAssocText } from "../src/stats/column/forbes-assoc-index";
assert.equal(parseForbesAssocText("12 4 4 20").ok, true);
const r = computeForbesAssoc({ a: 12, b: 4, c: 4, d: 20 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.forbesF - 1.875) < 1e-12);
assert.equal(computeForbesAssoc({ a: 0, b: 0, c: 4, d: 10 }).ok, false);
console.log("ok   forbes-assoc-index tests passed");
