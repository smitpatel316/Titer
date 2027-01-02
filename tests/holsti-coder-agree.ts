import assert from "node:assert/strict";
import { computeHolstiAgree, parseHolstiText } from "../src/stats/column/holsti-coder-agree";
assert.equal(parseHolstiText("40 45 55").ok, true);
const r = computeHolstiAgree({ matches: 40, n1: 45, n2: 55 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.holstiCR - 0.8) < 1e-12);
assert.equal(computeHolstiAgree({ matches: 50, n1: 45, n2: 55 }).ok, false);
assert.equal(computeHolstiAgree({ matches: 0, n1: 0, n2: 0 }).ok, false);
console.log("ok   holsti-coder-agree tests passed");
