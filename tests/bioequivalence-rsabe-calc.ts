import assert from "node:assert/strict";
import { computeCvwrSampleSize, computeEmaWidenedLimits, computeFdaRsabeBound } from "../src/lib/bioequivalence-rsabe-calc";

const f = computeFdaRsabeBound({ gmrPct: 98, ci90LoPct: 86, ci90HiPct: 112, sWr: 0.35 });
assert.ok(f.ok && f.scaledEligible && f.pass);
const e1 = computeEmaWidenedLimits({ cvWrPct: 25 });
assert.ok(e1.ok && !e1.widened && e1.lowerLimitPct === 80 && e1.upperLimitPct === 125);
const e2 = computeEmaWidenedLimits({ cvWrPct: 40 });
assert.ok(e2.ok && e2.widened && e2.lowerLimitPct < 80 && e2.upperLimitPct > 125);
const e3 = computeEmaWidenedLimits({ cvWrPct: 60 });
assert.ok(e3.ok && e3.lowerLimitPct === 69.84 && e3.upperLimitPct === 143.19);
const n = computeCvwrSampleSize({ cvWrPct: 35 });
assert.ok(n.ok && n.totalN % 2 === 0 && n.totalN >= 12);
assert.ok(!computeFdaRsabeBound({ gmrPct: 98, ci90LoPct: 110, ci90HiPct: 100, sWr: 0.35 }).ok);
console.log("1/1 bioequivalence-rsabe-calc tests passed.");