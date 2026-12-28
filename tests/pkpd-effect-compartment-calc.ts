/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBiophaseKe0Lag, computeIndirectTurnoverPd, computePkpdDriverIndex } from "../src/lib/pkpd-effect-compartment-calc";

const bio = computeBiophaseKe0Lag({ c0: 100, ke: 0.2, ke0: 0.5, ec50: 25, hillN: 1.5, timeH: 2 });
assert.equal(bio.ok, true);
if (bio.ok) assert.ok(bio.tMaxEffect > 2 && bio.effectAtTimePct > 50);
const idr = computeIndirectTurnoverPd({ kIn: 10, kOut: 0.5, modeType: "inhibition", maxFrac: 0.9, conc: 5, ic50OrEc50: 5 });
assert.equal(idr.ok, true);
if (idr.ok) assert.ok(Math.abs(idr.r0Baseline - 20) < 1e-9 && idr.rSteadyState < idr.r0Baseline);
const drv = computePkpdDriverIndex({ cMaxTotal: 40, auc24Total: 200, fu: 0.5, mic: 2, tauH: 12, tHalfH: 4 });
assert.equal(drv.ok, true);
if (drv.ok) assert.ok(drv.fCmaxOverMic === 10 && drv.fAucOverMic === 50 && drv.fTimeAboveMicPct > 90);
console.log("1/1 pkpd-effect-compartment-calc tests passed.");
