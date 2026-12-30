import assert from "node:assert/strict";
import {
  computeMeroFtMic,
  computeMeroInfusionRate,
  computeMeroRenalCrcl,
  parseStrictFinite,
} from "../src/lib/meropenem-extended-infusion-calc";

assert.equal(parseStrictFinite("1000"), 1000);
assert.equal(parseStrictFinite("  "), null);
const ft = computeMeroFtMic({ doseMg: 1000 });
// 3 h extended infusion: free end-of-infusion peak
// 0.98*(1000/3)/10*(1-e^-1.5) = 25.38 mg/L; fT>MIC ~ 80.4% of q8h.
assert.ok(ft.ok && Math.abs(ft.c0UnboundMgL - 25.379) < 0.01 && ft.fTAboveMicPct > 80 && ft.fTAboveMicPct < 81);
const ren = computeMeroRenalCrcl({ standardDoseMg: 1000, crclMlMin: 35 });
assert.ok(ren.ok && ren.recommendedRegimen === "1000 mg q12h");
const rate = computeMeroInfusionRate({ doseMg: 1000 });
assert.ok(rate.ok && Math.abs(rate.rateMlHr - 100 / 3) < 1e-9);
assert.ok(!computeMeroFtMic({ doseMg: 0 }).ok);
assert.ok(!computeMeroRenalCrcl({ standardDoseMg: 1000, crclMlMin: -1 }).ok);
console.log("1/1 meropenem-extended-infusion-calc tests passed.");
