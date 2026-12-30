import assert from "node:assert/strict";
import { computeDialysisExtractionCl, computeFractionRemovedHd, computePostHdSupplement } from "../src/lib/pk-renal-dialysis-extract-calc";

const e = computeDialysisExtractionCl({ bloodFlowMlMin: 300, cArterial: 100, cVenous: 65 });
assert.ok(e.ok && Math.abs(e.extractionRatio - 0.35) < 1e-6 && Math.abs(e.clHdMlMin - 105) < 1e-6);
const f = computeFractionRemovedHd({ clHdLh: 6, clNonDialysisLh: 1.5, durationH: 4, vdL: 35 });
assert.ok(f.ok && f.fractionRemovedPct > 30 && f.fractionRemovedPct < 70);
const s = computePostHdSupplement({ maintDoseMg: 1000, fractionRemovedPct: 45 });
assert.ok(s.ok && Math.abs(s.supplementDoseMg - 450) < 1e-6);
assert.ok(!computeDialysisExtractionCl({ bloodFlowMlMin: 300, cArterial: 50, cVenous: 80 }).ok);
console.log("1/1 pk-renal-dialysis-extract-calc tests passed.");
