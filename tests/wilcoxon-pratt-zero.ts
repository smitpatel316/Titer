import assert from "node:assert/strict";
import { computeWilcoxonPrattZero, parsePrattPairsText } from "../src/stats/column/wilcoxon-pratt-zero";

const p = parsePrattPairsText("10 10\n12 10\n15 10\n11 10\n14 10\n10 10\n13 10");
assert.ok(p.ok);
const r = computeWilcoxonPrattZero(p);
// Exact conditional p = 2/32 = 0.0625 (all 5 nonzero signs positive);
// the old normal-approx pin (p < 0.05) flipped alpha. Sweep195.
assert.ok(r.ok && r.n === 7 && r.nZeros === 2 && r.tPlus === 25 && r.tMinus === 0 && Math.abs(r.expectedT - 12.5) < 1e-9 && r.exactP && Math.abs(r.pValue - 0.0625) < 1e-12);
assert.ok(!parsePrattPairsText("1 1\n2 2").ok);
assert.ok(!computeWilcoxonPrattZero({ pairs: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 4 }, { x: 5, y: 5 }] }).ok);
console.log("1/1 wilcoxon-pratt-zero tests passed.");
