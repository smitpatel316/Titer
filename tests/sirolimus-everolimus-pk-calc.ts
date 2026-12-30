import assert from "node:assert/strict";
import {
  computeMtorStartDose,
  computeMtorSteadyStateWashout,
  computeMtorTroughAdjust,
  parseStrictFinite,
} from "../src/lib/sirolimus-everolimus-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("   "), null);
const st = computeMtorStartDose({ weightKg: 70 });
assert.ok(st.ok && Math.abs(st.maintenanceMgDay - 2.1) < 1e-9 && Math.abs(st.loadingDoseMg - 6.3) < 1e-9);
const adj = computeMtorTroughAdjust({ currentDoseMg: 2, measuredTroughNgMl: 4, targetTroughNgMl: 8 });
assert.ok(adj.ok && Math.abs(adj.newDoseMg - 4) < 1e-9 && Math.abs(adj.ratio - 2) < 1e-9);
const ss = computeMtorSteadyStateWashout({ halfLifeHours: 62, pctRemaining: 10 });
assert.ok(ss.ok && Math.abs(ss.timeToSsDays - (5 * 62) / 24) < 1e-9 && ss.daysToTargetPct > 8);
assert.ok(!computeMtorStartDose({ weightKg: 0 }).ok);
assert.ok(!computeMtorTroughAdjust({ currentDoseMg: 2, measuredTroughNgMl: 0 }).ok);
assert.ok(!computeMtorSteadyStateWashout({ halfLifeHours: 62, pctRemaining: 100 }).ok);
console.log("1/1 sirolimus-everolimus-pk-calc tests passed.");
