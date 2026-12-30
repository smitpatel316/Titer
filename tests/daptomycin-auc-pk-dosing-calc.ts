import assert from "node:assert/strict";
import { computeDaptomycinAucMic, computeDaptomycinCminCpk, computeDaptomycinWeightDose } from "../src/lib/daptomycin-auc-pk-dosing-calc";

const auc = computeDaptomycinAucMic({ c1MgL: 60, c2MgL: 20, deltaTHr: 12, micMgL: 0.5 });
assert.equal(auc.ok, true);
assert.ok(auc.auc24 > 500 && auc.targetMet);

const wt = computeDaptomycinWeightDose({ actualKg: 70, idealKg: 65, mgPerKg: 8 });
assert.equal(wt.ok, true);
assert.ok(Math.abs(wt.doseMg - 560) < 1e-9);

const cp = computeDaptomycinCminCpk({ cminMgL: 26 });
assert.equal(cp.ok, true);
assert.equal(cp.riskStatus, "Elevated CPK Risk (>=24.3 mg/L)");

assert.equal(computeDaptomycinAucMic({ c1MgL: 20, c2MgL: 30, deltaTHr: 12, micMgL: 0.5 }).ok, false);
assert.equal(computeDaptomycinCminCpk({ cminMgL: -1 }).ok, false);
console.log("ok   daptomycin-auc-pk-dosing-calc tests passed");
