import assert from "node:assert/strict";
import { computePkAccumulationIndex, computePkPeakTroughFluctuation, computePkWashoutThreshold } from "../src/lib/pk-accumulation-ss-index-calc";

const a = computePkAccumulationIndex({ halfLifeH: 12, tauH: 24 });
assert.ok(a.ok && Math.abs(a.accumulationIndex - 4 / 3) < 1e-9 && Math.abs(a.fractionRemainingAtTau - 0.25) < 1e-9);
const f = computePkPeakTroughFluctuation({ cmaxSs: 100, cminSs: 25, cavgSs: 50 });
assert.ok(f.ok && f.peakTroughRatio === 4 && f.fluctuationPct === 150 && f.swingPct === 300);
const w = computePkWashoutThreshold({ startConc: 100, thresholdConc: 3.125, halfLifeH: 12 });
assert.ok(w.ok && Math.abs(w.halfLives - 5) < 1e-9 && w.hours === 60);
assert.ok(!computePkPeakTroughFluctuation({ cmaxSs: 100, cminSs: 25, cavgSs: 10 }).ok);
console.log("1/1 pk-accumulation-ss-index-calc tests passed.");
