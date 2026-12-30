import assert from "node:assert/strict";
import { computeKolmogorovSmirnovTwo, parseKsTwoSampleText } from "../src/stats/column/kolmogorov-smirnov-two";

const p = parseKsTwoSampleText("1 2 3 4 5 6\n10 11 12 13 14 15");
assert.ok(p.ok);
const r = computeKolmogorovSmirnovTwo(p);
assert.ok(r.ok && r.m === 6 && r.n === 6 && Math.abs(r.dStat - 1) < 1e-9 && r.pValue < 0.01);
const same = computeKolmogorovSmirnovTwo({ groupX: [1, 2, 3, 4], groupY: [1, 2, 3, 4] });
assert.ok(same.ok && same.dStat === 0 && same.pValue === 1);
assert.ok(!parseKsTwoSampleText("1 2 3 4").ok);
assert.ok(!parseKsTwoSampleText("1 2 3\n4 5 6 7").ok);
console.log("1/1 kolmogorov-smirnov-two tests passed.");
// Sweep195: extra input lines are rejected, never silently dropped.
assert.ok(!parseKsTwoSampleText("1 2 3 4\n5 6 7 8\n9 10 11 12").ok);
