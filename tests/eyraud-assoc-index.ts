import assert from "node:assert/strict";
import { computeEyraudAssoc, parseEyraudAssocText } from "../src/stats/column/eyraud-assoc-index";
assert.equal(parseEyraudAssocText("9 1 1 9").ok, true);
const r = computeEyraudAssoc({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.eyraudE - 3.2) < 1e-12);
assert.equal(computeEyraudAssoc({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   eyraud-assoc-index tests passed");
