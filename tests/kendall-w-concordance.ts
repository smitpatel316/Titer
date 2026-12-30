import assert from "node:assert/strict";
import { computeKendallWConcordance, parseRaterMatrixText } from "../src/stats/grouped/kendall-w-concordance";

const p = parseRaterMatrixText("r1,r2,r3\n1,2,1\n2,1,2\n3,3,4\n4,5,3\n5,4,5\n6,6,6");
assert.ok(p.ok);
const r = computeKendallWConcordance({ matrix: p.matrix });
assert.ok(r.ok && Math.abs(r.w - 0.9111) < 1e-3 && r.pValue < 0.02 && r.meanSpearman > 0.85);
assert.ok(!parseRaterMatrixText("NaN,2\n2,1\n3,3").ok);
assert.ok(!parseRaterMatrixText("1,2\n2,1\n3,3,4").ok);
console.log("1/1 kendall-w-concordance tests passed.");
