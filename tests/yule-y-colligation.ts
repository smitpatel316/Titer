import assert from "node:assert/strict";
import { computeYuleY, parseYuleYText } from "../src/stats/column/yule-y-colligation";
assert.equal(parseYuleYText("9 1 1 9").ok, true);
const r = computeYuleY({ a: 9, b: 1, c: 1, d: 9 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.yuleY - 0.8) < 1e-12);
assert.equal(computeYuleY({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   yule-y-colligation tests passed");
