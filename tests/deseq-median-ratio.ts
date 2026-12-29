import assert from "node:assert/strict";
import { computeDeseqSizeFactors, parseCountMatrixText } from "../src/stats/column/deseq-median-ratio";
const r = computeDeseqSizeFactors({ counts: [[100,200],[50,100],[10,20],[1000,2000]] });
assert.ok(r.ok && Math.abs(r.sizeFactors[0] - Math.SQRT1_2) < 1e-9);
assert.ok(r.ok && Math.abs(r.sizeFactors[1] - Math.SQRT2) < 1e-9);
assert.ok(r.ok && Math.abs(r.normalizedTotals[0] - r.normalizedTotals[1]) < 1e-6);
const p = parseCountMatrixText("100,200\n50,100\n10,20");
assert.ok(p.ok && p.counts.length === 3);
assert.ok(!parseCountMatrixText("100,NaN\n50,100\n10,20").ok);
// Sweep188: corrupt first row is not a header; sample columns capped.
assert.ok(!parseCountMatrixText("NaN,10,10\n10,20,30\n5,5,5\n8,8,8").ok);
assert.ok(parseCountMatrixText("gene,s1,s2\n10,20\n5,5\n8,8").ok);
assert.ok(!computeDeseqSizeFactors({ counts: [Array(10001).fill(1), Array(10001).fill(2), Array(10001).fill(3)] }).ok);
console.log("1/1 deseq-median-ratio tests passed.");
