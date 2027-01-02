import assert from "node:assert/strict";
import { computeBennettS, parseBennettSText } from "../src/stats/column/bennett-s-agreement";
assert.equal(parseBennettSText("36 40 2").ok, true);
const r = computeBennettS({ matches: 36, total: 40, categories: 2 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.sScore - 0.8) < 1e-12);
assert.equal(computeBennettS({ matches: 5, total: 4, categories: 2 }).ok, false);
assert.equal(computeBennettS({ matches: 2, total: 4, categories: 1 }).ok, false);
console.log("ok   bennett-s-agreement tests passed");
