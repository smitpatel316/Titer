import assert from "node:assert/strict";
import {
  computeAminophyllineSaltConv,
  computeTheophyllineInfusionRate,
  computeTheophyllineLoadingDose,
  parseStrictFinite,
} from "../src/lib/theophylline-pk-infusion-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const ld = computeTheophyllineLoadingDose({ weightKg: 70, targetMgL: 12, currentMgL: 0 });
assert.ok(ld.ok && ld.vdL === 35 && ld.theophyllineLoadMg === 420 && Math.abs(ld.aminophyllineLoadMg - 525) < 1e-9);
const inf = computeTheophyllineInfusionRate({ weightKg: 70, targetCssMgL: 12, smoker: false });
assert.ok(inf.ok && Math.abs(inf.clearanceLHr - 2.8) < 1e-9 && Math.abs(inf.theophyllineMgHr - 33.6) < 1e-9);
const conv = computeAminophyllineSaltConv({ aminophyllineMg: 500 });
assert.ok(conv.ok && conv.theophyllineMg === 400);
assert.ok(!computeTheophyllineLoadingDose({ weightKg: 0 }).ok);
assert.ok(!computeAminophyllineSaltConv({ aminophyllineMg: -10 }).ok);
console.log("1/1 theophylline-pk-infusion-calc tests passed.");
