import assert from "node:assert/strict";
import { computeMnaseEnzymeTitration, computeMnaseMonoFraction, computeMnaseNrlSpacing } from "../src/lib/mnase-seq-nucleosome-calc";

const m = computeMnaseMonoFraction({ monoReads: 7500, totalReads: 10000 });
assert.equal(m.ok, true);
assert.ok(Math.abs(m.monoFractionPct - 75) < 1e-9);
assert.equal(m.digestionTier, "Optimal (60-85%)");

const nrl = computeMnaseNrlSpacing({ peakSizesBp: [150, 340, 530] });
assert.equal(nrl.ok, true);
assert.ok(Math.abs(nrl.nrlBp - 190) < 1e-9);
assert.ok(Math.abs(nrl.linkerBp - 43) < 1e-9);

const enz = computeMnaseEnzymeTitration({ chromatinUg: 20, unitsPerUg: 0.5, stockUnitsPerUl: 2 });
assert.equal(enz.ok, true);
assert.ok(Math.abs(enz.enzymeVolumeUl - 5) < 1e-9);

assert.equal(computeMnaseMonoFraction({ monoReads: 110, totalReads: 100 }).ok, false);
assert.equal(computeMnaseNrlSpacing({ peakSizesBp: [300, 200] }).ok, false);
console.log("ok   mnase-seq-nucleosome-calc tests passed");
