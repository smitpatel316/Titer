import assert from "node:assert/strict";
import {
  computeCsaAuc04C2Proxy,
  computeCsaC2AbsorptionAdj,
  computeCsaWeightDose,
  parseStrictFinite,
} from "../src/lib/cyclosporine-c0-c2-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const wd = computeCsaWeightDose({ weightKg: 70, mgPerKgDay: 6 });
assert.ok(wd.ok && wd.totalDailyMg === 420 && wd.q12hDoseMg === 210);
const adj = computeCsaC2AbsorptionAdj({ currentDailyMg: 400, currentC2NgMl: 800, targetC2NgMl: 1000 });
assert.ok(adj.ok && Math.abs(adj.newDailyMg - 500) < 1e-9);
const auc = computeCsaAuc04C2Proxy({ c2NgMl: 800 });
assert.ok(auc.ok && Math.abs(auc.estimatedAuc04 - 2490) < 1e-9);
assert.ok(!computeCsaWeightDose({ weightKg: 0 }).ok);
assert.ok(!computeCsaAuc04C2Proxy({ c2NgMl: 0 }).ok);
console.log("1/1 cyclosporine-c0-c2-pk-calc tests passed.");
