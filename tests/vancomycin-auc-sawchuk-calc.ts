import assert from "node:assert/strict";
import {
  computeDoseForTargetAuc,
  computeSawchukKeVd,
  computeTwoSampleAuc24,
} from "../src/lib/vancomycin-auc-sawchuk-calc";

const sk = computeSawchukKeVd({ doseMg: 1000, tInfHr: 1, tauHr: 12, c1MgL: 30, c2MgL: 15, deltaTHr: 8, t1PostInfHr: 1 });
assert.ok(sk.ok && Math.abs(sk.halfLifeHr - 8) < 1e-5 && sk.vdL > 20 && sk.vdL < 60);
assert.ok(!computeSawchukKeVd({ doseMg: 1000, c1MgL: 15, c2MgL: 30, deltaTHr: 8 }).ok);

const auc = computeTwoSampleAuc24({ cPeakMgL: 30, cTroughMgL: 12, kePerHr: 0.1, tInfHr: 1, tauHr: 12 });
assert.ok(auc.ok && auc.auc24 > 350 && auc.auc24 < 450);

const adj = computeDoseForTargetAuc({ currentDailyDoseMg: 2000, currentAuc24: 400, targetAuc24: 500, tauHr: 12 });
assert.ok(adj.ok && Math.abs(adj.newTotalDailyMg - 2500) < 1e-6 && Math.abs(adj.newDosePerIntervalMg - 1250) < 1e-6);
console.log("1/1 vancomycin-auc-sawchuk-calc tests passed.");
