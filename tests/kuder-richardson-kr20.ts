import assert from "node:assert/strict";
import { computeKuderRichardson20, parseKr20ProbsText } from "../src/stats/column/kuder-richardson-kr20";
assert.equal(parseKr20ProbsText("0.5 0.5 0.5 0.5").ok, true);
const r = computeKuderRichardson20({ itemProbs: Array(10).fill(0.5), totalVariance: 10 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.kr20 - (10 / 9) * 0.75) < 1e-12);
assert.equal(computeKuderRichardson20({ itemProbs: [0.5], totalVariance: 1 }).ok, false);
assert.equal(computeKuderRichardson20({ itemProbs: [0.5, 0.5], totalVariance: 0 }).ok, false);
console.log("ok   kuder-richardson-kr20 tests passed");
