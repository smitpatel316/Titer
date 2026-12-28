/// <reference types="node" />
import assert from "node:assert/strict";
import { computeAmsulfCutGrams, computeDialysisSaltDecay, computeTwoStepCutPlan } from "../src/lib/protein-precip-amsulf-calc";

const c = computeAmsulfCutGrams({ initialPct: 20, targetPct: 60, volumeMl: 100, tempC: 0 });
assert.equal(c.ok && c.totalGrams > 20 && c.totalGrams < 30, true);
const t2 = computeTwoStepCutPlan({ lowCutPct: 30, highCutPct: 65, volumeMl: 100, tempC: 0 });
assert.equal(t2.ok && t2.step1Grams > 0 && t2.step2Grams > 0, true);
const d = computeDialysisSaltDecay({ sampleVolMl: 5, bufferVolMl: 500, changes: 3, initialSaltMm: 2000 });
assert.equal(d.ok && d.residualSaltMm < 0.01, true);
assert.equal(computeAmsulfCutGrams({ initialPct: 60, targetPct: 30, volumeMl: 100 }).ok, false);
console.log("1/1 protein-precip-amsulf-calc tests passed.");
