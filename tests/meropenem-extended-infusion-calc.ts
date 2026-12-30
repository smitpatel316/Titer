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
assert.ok(ft.ok && Math.abs(ft.c0UnboundMgL - 49) < 1e-9 && ft.fTAboveMicPct > 62 && ft.fTAboveMicPct < 63);
const ren = computeMeroRenalCrcl({ standardDoseMg: 1000, crclMlMin: 35 });
assert.ok(ren.ok && ren.recommendedRegimen === "1000 mg q12h");
const rate = computeMeroInfusionRate({ doseMg: 1000 });
assert.ok(rate.ok && Math.abs(rate.rateMlHr - 100 / 3) < 1e-9);
assert.ok(!computeMeroFtMic({ doseMg: 0 }).ok);
assert.ok(!computeMeroRenalCrcl({ standardDoseMg: 1000, crclMlMin: -1 }).ok);
console.log("1/1 meropenem-extended-infusion-calc tests passed.");
