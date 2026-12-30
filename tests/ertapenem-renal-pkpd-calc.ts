import assert from "node:assert/strict";
import { computeErtapenemAlbuminFu, computeErtapenemFtMic, computeErtapenemRenalDose } from "../src/lib/ertapenem-renal-pkpd-calc";
assert.equal(computeErtapenemFtMic({ doseMg: 1000, intervalHr: 24, infusionHr: 0.5, crclMlMin: 60, weightKg: 70, micMgL: 0.5 }).ok, true);
assert.equal(computeErtapenemRenalDose({ crclMlMin: 60 }).ok, true);
assert.equal(computeErtapenemAlbuminFu({ albuminGdL: 2.5 }).ok, true);
assert.equal(computeErtapenemAlbuminFu({ albuminGdL: 0 }).ok, false);
console.log("ok   ertapenem-renal-pkpd-calc tests passed");
