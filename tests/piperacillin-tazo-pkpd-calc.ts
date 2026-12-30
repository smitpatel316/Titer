import assert from "node:assert/strict";
import { computePiptazoFtMic, computePiptazoInfusionRate, computePiptazoRenalDose } from "../src/lib/piperacillin-tazo-pkpd-calc";

const ft = computePiptazoFtMic({ doseG: 4.5, intervalHr: 8, infusionHr: 4, crclMlMin: 80, weightKg: 70, micMgL: 16 });
assert.equal(ft.ok, true);
assert.ok(Math.abs(ft.ftAboveMicPct - 79.52) < 0.1); // sweep196 up-crossing correction (was >80 crediting whole infusion)

const ren = computePiptazoRenalDose({ crclMlMin: 30 });
assert.equal(ren.ok, true);
assert.ok(ren.recommendedRegimen.includes("3.375 g q8h"));

const inf = computePiptazoInfusionRate({ bagVolumeMl: 100, doseG: 4.5, durationHr: 4 });
assert.equal(inf.ok, true);
assert.ok(Math.abs(inf.rateMlHr - 25) < 1e-9);

assert.equal(computePiptazoFtMic({ doseG: 4.5, intervalHr: 8, infusionHr: 8, crclMlMin: 80, weightKg: 70, micMgL: 16 }).ok, false);
console.log("ok   piperacillin-tazo-pkpd-calc tests passed");
