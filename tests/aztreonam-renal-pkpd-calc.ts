import assert from "node:assert/strict";
import { computeAztreonamFtMic, computeAztreonamInfusionMix, computeAztreonamRenalDose } from "../src/lib/aztreonam-renal-pkpd-calc";
assert.equal(computeAztreonamFtMic({ doseG: 2, intervalHr: 8, infusionHr: 2, crclMlMin: 70, weightKg: 70, micMgL: 4 }).ok, true);
assert.equal(computeAztreonamRenalDose({ crclMlMin: 70 }).ok, true);
assert.equal(computeAztreonamInfusionMix({ bagVolumeMl: 50, durationHr: 2, doseG: 2 }).ok, true);
assert.equal(computeAztreonamRenalDose({ crclMlMin: -5 }).ok, false);
console.log("ok   aztreonam-renal-pkpd-calc tests passed");
