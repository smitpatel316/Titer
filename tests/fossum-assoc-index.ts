import assert from "node:assert/strict";
import { computeFossumAssoc, parseFossumAssocText } from "../src/stats/column/fossum-assoc-index";
assert.equal(parseFossumAssocText("8 2 2 8").ok, true);
const r = computeFossumAssoc({ a: 8, b: 2, c: 2, d: 8 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.fossumF - 11.25) < 1e-12);
assert.equal(computeFossumAssoc({ a: 0, b: 0, c: 4, d: 10 }).ok, false);
console.log("ok   fossum-assoc-index tests passed");
