import assert from "node:assert/strict";
import { computeCefepimeFtMic, computeCefepimeNeurotoxTrough, computeCefepimeRenalRegimen } from "../src/lib/cefepime-pkpd-ft-mic-calc";

const ft = computeCefepimeFtMic({ doseMg: 2000, intervalHr: 8, infusionHr: 3, crclMlMin: 80, weightKg: 70, micMgL: 8 });
assert.equal(ft.ok, true);
assert.ok(ft.ftAboveMicPct > 90);

const ren = computeCefepimeRenalRegimen({ crclMlMin: 45 });
assert.equal(ren.ok, true);
assert.equal(ren.recommendedRegimen, "2 g q12h");

const ntx = computeCefepimeNeurotoxTrough({ troughMgL: 25 });
assert.equal(ntx.ok, true);
assert.equal(ntx.riskTier, "Watch (>20 mg/L)");

assert.equal(computeCefepimeFtMic({ doseMg: 2000, intervalHr: 8, infusionHr: 8, crclMlMin: 80, weightKg: 70, micMgL: 8 }).ok, false);
assert.equal(computeCefepimeNeurotoxTrough({ troughMgL: -1 }).ok, false);
console.log("ok   cefepime-pkpd-ft-mic-calc tests passed");
