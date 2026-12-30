import assert from "node:assert/strict";
import {
  computeAntibodyCocktailMix,
  computeBeadEventsAcquisition,
  computeFmoTubeMatrix,
} from "../src/lib/flow-comp-beads-fmo-calc";

const mix = computeAntibodyCocktailMix({ samples: 10, overagePct: 10, ulPerTest: 5, stainingVolUl: 100 });
assert.ok(mix.ok && Math.abs(mix.effectiveSamples - 11) < 1e-6 && Math.abs(mix.antibodyVolUl - 55) < 1e-6);
assert.ok(!computeAntibodyCocktailMix({ samples: 10, ulPerTest: 120, stainingVolUl: 100 }).ok);

const fmo = computeFmoTubeMatrix({ nColors: 8, includeUnstained: true, includeFullStain: true });
assert.ok(fmo.ok && fmo.totalControls === 18);
assert.ok(!computeFmoTubeMatrix({ nColors: 1 }).ok);

const beads = computeBeadEventsAcquisition({ positiveEventsTarget: 10000, positiveFractionPct: 50, flowRateEventsPerSec: 1000 });
assert.ok(beads.ok && beads.totalEventsNeeded === 20000 && Math.abs(beads.acquisitionTimeMin - 20 / 60) < 1e-6);
console.log("1/1 flow-comp-beads-fmo-calc tests passed.");
