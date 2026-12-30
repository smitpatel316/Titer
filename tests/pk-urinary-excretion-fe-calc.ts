import assert from "node:assert/strict";
import {
  computeRenalClearanceAe,
  computeRenalFractionFe,
  computeSigmaMinusKe,
} from "../src/lib/pk-urinary-excretion-fe-calc";

const fe = computeRenalFractionFe({ aeInfMg: 60, doseMg: 100, clTotalLHr: 10 });
assert.ok(fe.ok && Math.abs(fe.fe - 0.6) < 1e-6 && fe.clNonRenal !== null && Math.abs(fe.clNonRenal - 4) < 1e-6);
assert.ok(!computeRenalFractionFe({ aeInfMg: 120, doseMg: 100 }).ok);

const cl = computeRenalClearanceAe({ aeIntervalMg: 50, aucIntervalMgHrL: 5, gfrLHr: 7.2 });
assert.ok(cl.ok && Math.abs(cl.clRenalLHr - 10) < 1e-6 && cl.mechanism.includes("secretion"));

const sm = computeSigmaMinusKe({ aeInfMg: 100, aeCumulativeTMg: 50, timeHr: 4 });
assert.ok(sm.ok && Math.abs(sm.halfLifeHr - 4) < 1e-6);
console.log("1/1 pk-urinary-excretion-fe-calc tests passed.");
