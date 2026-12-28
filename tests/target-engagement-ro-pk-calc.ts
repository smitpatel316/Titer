import assert from "node:assert/strict";
import { computeBiomarkerImaxShift, computeCavgToRoTarget, computeFreeDrugRo } from "../src/lib/target-engagement-ro-pk-calc";

const r = computeFreeDrugRo({ freeConcNm: 45, kdNm: 5 });
assert.ok(r.ok && Math.abs(r.roPct - 90) < 1e-6);
const c = computeCavgToRoTarget({ targetRoPct: 90, kdNm: 5, fuPlasma: 0.1 });
assert.ok(c.ok && Math.abs(c.cuTargetNm - 45) < 1e-6 && Math.abs(c.ctotalTargetNm - 450) < 1e-6);
const b = computeBiomarkerImaxShift({ concNm: 10, ic50Nm: 10, iMaxPct: 90 });
assert.ok(b.ok && Math.abs(b.inhibitionPct - 45) < 1e-6);
assert.ok(!computeFreeDrugRo({ freeConcNm: -1, kdNm: 5 }).ok);
console.log("1/1 target-engagement-ro-pk-calc tests passed.");