import assert from "node:assert/strict";
import {
  computeGancIvWeight,
  computeValganPediatricBsa,
  computeValganRenalCrcl,
  parseStrictFinite,
} from "../src/lib/ganciclovir-valganciclovir-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const iv = computeGancIvWeight({ weightKg: 70 });
assert.ok(iv.ok && iv.inductionMg === 350 && iv.maintenanceMg === 350);
const ren = computeValganRenalCrcl({ crclMlMin: 45 });
assert.ok(ren.ok && ren.inductionRegimen === "450 mg q12h" && ren.maintenanceRegimen === "450 mg q24h");
const ped = computeValganPediatricBsa({ bsaM2: 1.2, crclMlMin: 80 });
assert.ok(ped.ok && Math.abs(ped.dailyDoseMg - 672) < 1e-9);
assert.ok(!computeGancIvWeight({ weightKg: 0 }).ok);
assert.ok(!computeValganRenalCrcl({ crclMlMin: -5 }).ok);
console.log("1/1 ganciclovir-valganciclovir-pk-calc tests passed.");
