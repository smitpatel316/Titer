import assert from "node:assert/strict";
import { computeFlucytosinePeakCheck, computeFlucytosineRenalInterval, computeFlucytosineWeightDose } from "../src/lib/flucytosine-tdm-pk-calc";

const pk = computeFlucytosinePeakCheck({ peakMgL: 55 });
assert.equal(pk.ok, true);
assert.equal(pk.status, "Therapeutic (30-80 mg/L)");

const ren = computeFlucytosineRenalInterval({ crclMlMin: 30 });
assert.equal(ren.ok, true);
assert.equal(ren.interval, "q12h");

const wt = computeFlucytosineWeightDose({ weightKg: 70 });
assert.equal(wt.ok, true);
assert.ok(Math.abs(wt.perDoseMg - 1750) < 1e-9);

assert.equal(computeFlucytosinePeakCheck({ peakMgL: -1 }).ok, false);
console.log("ok   flucytosine-tdm-pk-calc tests passed");
