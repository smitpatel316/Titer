import assert from "node:assert/strict";
import {
  computeBuAucAdjust,
  computeBuCumulativeExposure,
  computeBuStartDose,
  parseStrictFinite,
} from "../src/lib/busulfan-auc-conditioning-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite(""), null);
const st = computeBuStartDose({ weightKg: 70 });
assert.ok(st.ok && Math.abs(st.doseMg - 224) < 1e-9);
const adj = computeBuAucAdjust({ currentDoseMg: 224, observedAucUmMin: 4200, targetAucUmMin: 4800 });
assert.ok(adj.ok && Math.abs(adj.newDoseMg - 256) < 1e-9);
const cum = computeBuCumulativeExposure({ dailyAucUmMin: 4800, days: 4 });
assert.ok(cum.ok && cum.cumUmMin === 19200 && Math.abs(cum.cumMgHrL - (19200 * 246.304) / 60000) < 1e-9);
assert.ok(!computeBuStartDose({ weightKg: 0 }).ok);
assert.ok(!computeBuAucAdjust({ currentDoseMg: 224, observedAucUmMin: 0 }).ok);
assert.ok(!computeBuCumulativeExposure({ dailyAucUmMin: 4800, days: 0 }).ok);
console.log("1/1 busulfan-auc-conditioning-calc tests passed.");
