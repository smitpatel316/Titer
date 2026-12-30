import assert from "node:assert/strict";
import { computeCeftoloFtMic, computeCeftoloInfusionRate, computeCeftoloRenalDose } from "../src/lib/ceftolozane-tazo-pkpd-calc";
assert.equal(computeCeftoloFtMic({ doseG: 3, intervalHr: 8, infusionHr: 1, crclMlMin: 70, weightKg: 70, micMgL: 4 }).ok, true);
assert.equal(computeCeftoloRenalDose({ crclMlMin: 70 }).ok, true);
assert.equal(computeCeftoloInfusionRate({ bagVolumeMl: 100, durationHr: 1 }).ok, true);
assert.equal(computeCeftoloRenalDose({ crclMlMin: -1 }).ok, false);
console.log("ok   ceftolozane-tazo-pkpd-calc tests passed");
