import assert from "node:assert/strict";
import {
  computeFrictionalRatio,
  computeS20wCorrection,
  computeSvedbergMw,
} from "../src/lib/auc-sedimentation-calc";

// 1. s20,w correction
const sc = computeS20wCorrection({ sObsS: 6.2, bufferDensityGMl: 1.005, bufferViscCp: 1.02, vbarMlG: 0.73 });
assert.equal(sc.ok, true);
assert.ok(sc.s20wS > 6.3 && sc.s20wS < 6.6);
assert.equal(computeS20wCorrection({ sObsS: 6.2, bufferDensityGMl: 1.5, bufferViscCp: 1.02, vbarMlG: 0.73 }).ok, false);

// 2. Svedberg MW (IgG-like: s=6.5 S, D=3.9 Fick -> ~150 kDa)
const mw = computeSvedbergMw({ s20wS: 6.5, d20wFick: 3.9, vbarMlG: 0.73 });
assert.equal(mw.ok, true);
assert.ok(mw.mwKda > 140 && mw.mwKda < 165);
assert.ok(mw.stokesRadiusNm > 4.5 && mw.stokesRadiusNm < 6.5);

// 3. Frictional ratio (IgG is elongated ~1.5)
const fr = computeFrictionalRatio({ mwKda: 150, s20wS: 6.5, vbarMlG: 0.73 });
assert.equal(fr.ok, true);
assert.ok(fr.frictionalRatio > 1.3 && fr.frictionalRatio < 1.8);
assert.equal(computeFrictionalRatio({ mwKda: 0, s20wS: 6.5 }).ok, false);

console.log("auc-sedimentation-calc: 3/3 checks passed");
