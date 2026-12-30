import assert from "node:assert/strict";
import { computeYuleQ, parseYuleQText } from "../src/stats/column/yule-q-association";
assert.equal(parseYuleQText("10 2 2 6").ok, true);
const r = computeYuleQ({ a: 10, b: 2, c: 2, d: 6 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.yuleQ - 56 / 64) < 1e-12);
const sep = computeYuleQ({ a: 5, b: 0, c: 0, d: 5 });
assert.equal(sep.ok, true); assert.equal(sep.yuleQ, 1); assert.ok(sep.oddsRatioText.startsWith("Inf"));
assert.equal(computeYuleQ({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   yule-q-association tests passed");
