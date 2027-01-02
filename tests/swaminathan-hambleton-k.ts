import assert from "node:assert/strict";
import { computeSwaminathanK, parseSwaminathanText } from "../src/stats/column/swaminathan-hambleton-k";
assert.equal(parseSwaminathanText("70 5 5 20").ok, true);
const r = computeSwaminathanK({ mm: 70, mn: 5, nm: 5, nn: 20 });
assert.equal(r.ok, true);
assert.ok(Math.abs(r.pConsistency - 0.9) < 1e-12);
assert.ok(Math.abs(r.kappaMastery - 11 / 15) < 1e-12);
assert.equal(computeSwaminathanK({ mm: 10, mn: 0, nm: 0, nn: 0 }).ok, false);
console.log("ok   swaminathan-hambleton-k tests passed");
