import assert from "node:assert/strict";
import { computeKuderRichardson21, parseKr21SummaryText } from "../src/stats/column/kuder-richardson-kr21";
assert.equal(parseKr21SummaryText("10 5 10").ok, true);
const r = computeKuderRichardson21({ kItems: 10, meanScore: 5, totalVariance: 10 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.kr21 - (10 / 9) * 0.75) < 1e-12);
assert.equal(computeKuderRichardson21({ kItems: 1, meanScore: 0.5, totalVariance: 1 }).ok, false);
assert.equal(computeKuderRichardson21({ kItems: 10, meanScore: 12, totalVariance: 10 }).ok, false);
console.log("ok   kuder-richardson-kr21 tests passed");
