import assert from "node:assert/strict";
import { computeMendelianRandomization, parseMrVariantText } from "../src/stats/column/mendelian-randomization-ivw";
const r = computeMendelianRandomization({ variants: [
  { bx: 0.1, by: 0.05, sy: 0.02 }, { bx: 0.2, by: 0.1, sy: 0.03 },
  { bx: 0.3, by: 0.15, sy: 0.04 }, { bx: 0.15, by: 0.075, sy: 0.025 },
  { bx: 0.25, by: 0.125, sy: 0.035 }] });
assert.ok(r.ok && Math.abs(r.ivw - 0.5) < 1e-9 && Math.abs(r.weightedMedian - 0.5) < 1e-9);
assert.ok(r.ok && Math.abs(r.eggerIntercept) < 1e-9 && r.q < 1e-9);
const p = parseMrVariantText("bx,by,sy\n0.1,0.05,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04");
assert.ok(p.ok && p.variants.length === 3);
assert.ok(!parseMrVariantText("0.1,NaN,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04").ok);
console.log("1/1 mendelian-randomization-ivw tests passed.");
