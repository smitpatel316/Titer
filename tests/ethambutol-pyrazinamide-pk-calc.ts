import assert from "node:assert/strict";
import { computeEmbC2hrCheck, computeEmbPzaWeightDose, computePzaC2hrCheck } from "../src/lib/ethambutol-pyrazinamide-pk-calc";
const e = computeEmbC2hrCheck({ c2hrMgL: 4, crclMlMin: 20 });
assert.equal(e.ok && e.renalFlag, true);
assert.equal(computePzaC2hrCheck({ c2hrMgL: 35 }).ok, true);
const w = computeEmbPzaWeightDose({ weightKg: 65 });
assert.equal(w.ok && w.embMg === 1200 && w.pzaMg === 1500, true);
assert.equal(computeEmbPzaWeightDose({ weightKg: 10 }).ok, false);
console.log("ok   ethambutol-pyrazinamide-pk-calc tests passed");
