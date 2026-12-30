import assert from "node:assert/strict";
import {
  computeAbsorptionLagProfile,
  computeBatemanTmaxCmax,
  computeOralAucClearance,
} from "../src/lib/pk-oral-flipflop-ka-calc";

const b = computeBatemanTmaxCmax({ doseMg: 100, vdL: 20, kaPerHr: 1.2, kePerHr: 0.2, fBio: 0.8 });
assert.ok(b.ok && !b.flipFlop && b.tMax > 1.7 && b.tMax < 1.9 && b.cMax > 2);

const ff = computeBatemanTmaxCmax({ doseMg: 100, vdL: 20, kaPerHr: 0.1, kePerHr: 0.5 });
assert.ok(ff.ok && ff.flipFlop);

const eq = computeBatemanTmaxCmax({ doseMg: 100, vdL: 20, kaPerHr: 0.5, kePerHr: 0.5 });
assert.ok(eq.ok && Math.abs(eq.tMax - 2) < 1e-6);

const auc = computeOralAucClearance({ doseMg: 100, clOverFLHr: 5, kaPerHr: 1, kePerHr: 0.25 });
assert.ok(auc.ok && Math.abs(auc.aucMgHrL - 20) < 1e-6 && Math.abs(auc.mrtOralHr - 5) < 1e-6);

const lag0 = computeAbsorptionLagProfile({ doseMg: 100, vdL: 20, kaPerHr: 1, kePerHr: 0.2, tLagHr: 0.5, tEvalHr: 0.4 });
assert.ok(lag0.ok && lag0.concMgL === 0);
const lag1 = computeAbsorptionLagProfile({ doseMg: 100, vdL: 20, kaPerHr: 1, kePerHr: 0.2, tLagHr: 0.5, tEvalHr: 2.0 });
assert.ok(lag1.ok && lag1.concMgL > 0);
console.log("1/1 pk-oral-flipflop-ka-calc tests passed.");
