import assert from "node:assert/strict";
import { computeStilesAssoc, parseStilesText } from "../src/stats/column/stiles-assoc-index";
assert.equal(parseStilesText("18 2 2 18").ok, true);
const r = computeStilesAssoc({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.stilesLog10 - Math.log10(22.5)) < 1e-12);
assert.equal(computeStilesAssoc({ a: 5, b: 5, c: 5, d: 5 }).ok, false);
assert.equal(computeStilesAssoc({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   stiles-assoc-index tests passed");
