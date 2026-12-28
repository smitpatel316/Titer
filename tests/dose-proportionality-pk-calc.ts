/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDoseNormalizedQc, computeMmSaturableCl, computePowerModelSmith } from "../src/lib/dose-proportionality-pk-calc";

const pm = computePowerModelSmith({ doses: [10, 30, 100, 300], aucs: [102, 295, 990, 3040] });
assert.equal(pm.ok, true);
if (pm.ok) assert.ok(pm.proportional && Math.abs(pm.beta - 1) < 0.02);
const dn = computeDoseNormalizedQc({ doses: [10, 30, 100], aucs: [100, 300, 1000] });
assert.equal(dn.ok && dn.cvPct === 0, true);
const mm = computeMmSaturableCl({ vMax: 100, km: 50, conc: 50 });
assert.equal(mm.ok && mm.clAtConc === 1 && mm.saturationPct === 50, true);
console.log("1/1 dose-proportionality-pk-calc tests passed.");
