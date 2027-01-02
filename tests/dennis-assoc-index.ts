import assert from "node:assert/strict";
import { computeDennisAssoc, parseDennisAssocText } from "../src/stats/column/dennis-assoc-index";
assert.equal(parseDennisAssocText("12 4 4 16").ok, true);
const r = computeDennisAssoc({ a: 12, b: 4, c: 4, d: 16 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.dennisD - 11 / 6) < 1e-12);
assert.equal(computeDennisAssoc({ a: 0, b: 0, c: 4, d: 10 }).ok, false);
console.log("ok   dennis-assoc-index tests passed");
