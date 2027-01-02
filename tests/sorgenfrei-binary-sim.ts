import assert from "node:assert/strict";
import { computeSorgenfrei, parseSorgenfreiText } from "../src/stats/column/sorgenfrei-binary-sim";
assert.equal(parseSorgenfreiText("18 2 2 18").ok, true);
const r = computeSorgenfrei({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.sorgenfrei - 0.81) < 1e-12);
assert.equal(computeSorgenfrei({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   sorgenfrei-binary-sim tests passed");
