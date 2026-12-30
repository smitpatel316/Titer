import assert from "node:assert/strict";
import {
  computeTacrolimusAucTroughEst,
  computeTacrolimusDoseRatioAdj,
  computeTacrolimusWeightDose,
  parseStrictFinite,
} from "../src/lib/tacrolimus-trough-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const wd = computeTacrolimusWeightDose({ weightKg: 70, mgPerKgDay: 0.1 });
assert.ok(wd.ok && Math.abs(wd.totalDailyMg - 7) < 1e-9 && Math.abs(wd.q12hDoseMg - 3.5) < 1e-9);
const adj = computeTacrolimusDoseRatioAdj({ currentDailyMg: 4, currentC0NgMl: 5, targetC0NgMl: 8 });
assert.ok(adj.ok && Math.abs(adj.newDailyDoseMg - 6.4) < 1e-9);
const auc = computeTacrolimusAucTroughEst({ c0NgMl: 5 });
assert.ok(auc.ok && Math.abs(auc.estimatedAuc012 - 98.9) < 1e-9 && auc.status.startsWith("Low"));
assert.ok(!computeTacrolimusWeightDose({ weightKg: 0 }).ok);
assert.ok(!computeTacrolimusAucTroughEst({ c0NgMl: 0 }).ok);
console.log("1/1 tacrolimus-trough-pk-calc tests passed.");
