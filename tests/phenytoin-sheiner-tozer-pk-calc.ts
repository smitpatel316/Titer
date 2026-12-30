import assert from "node:assert/strict";
import {
  computePhenytoinFreeFraction,
  computeSheinerTozerCorrected,
  computeWinterTozerRenal,
} from "../src/lib/phenytoin-sheiner-tozer-pk-calc";

const st = computeSheinerTozerCorrected({ measuredTotalMcgMl: 10, albuminGDl: 2.0 });
assert.ok(st.ok && Math.abs(st.divisor - 0.5) < 1e-6 && Math.abs(st.correctedTotalMcgMl - 20) < 1e-6);

const wt = computeWinterTozerRenal({ measuredTotalMcgMl: 6, albuminGDl: 2.0 });
assert.ok(wt.ok && Math.abs(wt.divisor - 0.3) < 1e-6 && Math.abs(wt.correctedTotalMcgMl - 20) < 1e-6);

const ff = computePhenytoinFreeFraction({ freeMcgMl: 1.5, totalMcgMl: 10 });
assert.ok(ff.ok && Math.abs(ff.freeFractionPct - 15) < 1e-6 && ff.therapeuticStatus.startsWith("Therapeutic"));
assert.ok(!computePhenytoinFreeFraction({ freeMcgMl: 12, totalMcgMl: 10 }).ok);
console.log("1/1 phenytoin-sheiner-tozer-pk-calc tests passed.");
