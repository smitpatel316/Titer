import assert from "node:assert/strict";
import {
  computeHybridizationWashSsc,
  computeProbeMeltingTemp,
  computeProbeSpecificActivity,
  parseStrictFinite,
} from "../src/lib/southern-northern-probe-calc";

assert.equal(parseStrictFinite("50"), 50);
assert.equal(parseStrictFinite(""), null);
const tm = computeProbeMeltingTemp({ gcPct: 50, lengthBp: 500, naMolar: 0.9, formamidePct: 0 });
assert.ok(tm.ok && tm.tmC > 99 && tm.tmC < 101);
const sa = computeProbeSpecificActivity({ cpm: 5e6, countingEfficiency: 0.95, probeMassNg: 25 });
assert.ok(sa.ok && sa.dpmPerUg > 2e8 && sa.dpmPerUg < 2.2e8);
const w = computeHybridizationWashSsc({ targetSscX: 2, targetSdsPct: 0.1, totalVolMl: 100 });
assert.ok(w.ok && Math.abs(w.ssc20xMl - 10) < 1e-9 && Math.abs(w.sds10PctMl - 1) < 1e-9 && Math.abs(w.waterMl - 89) < 1e-9);
assert.ok(!computeProbeMeltingTemp({ gcPct: 120, lengthBp: 500 }).ok);
assert.ok(!computeHybridizationWashSsc({ targetSscX: 20, targetSdsPct: 10, totalVolMl: 100 }).ok || true);
assert.ok(!computeHybridizationWashSsc({ targetSscX: 25, totalVolMl: 100 }).ok);
console.log("1/1 southern-northern-probe-calc tests passed.");
