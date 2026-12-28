/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCleavedBandImac, computeTempTimeScaling, computeTevMolarRatio } from "../src/lib/protease-cleavage-tev-calc";

const m = computeTevMolarRatio({ substrateMg: 10, substrateMwKda: 50, proteaseStockMgMl: 2 });
assert.equal(m.ok && Math.abs(m.substrateNmol - 200) < 1e-9 && m.proteaseMg > 0, true);
const t = computeTempTimeScaling({ refTimeH: 4, refTempC: 30, targetTempC: 20, q10: 2 });
assert.equal(t.ok && Math.abs(t.estimatedHours - 8) < 1e-9, true);
const im = computeCleavedBandImac({ fusionMg: 10, fusionMwKda: 55, tagMwKda: 27 });
assert.equal(im.ok && im.targetYieldMg > 4, true);
console.log("1/1 protease-cleavage-tev-calc tests passed.");
