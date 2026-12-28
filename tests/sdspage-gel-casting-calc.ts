/// <reference types="node" />
import assert from "node:assert/strict";
import { computeGradientGelSolutions, computeResolvingStackingMix, computeTargetKdaSelector } from "../src/lib/sdspage-gel-casting-calc";

const mix = computeResolvingStackingMix({ gelCount: 2, resolvingVolPerGelMl: 7.5, stackingVolPerGelMl: 2.5, resolvingPct: 12, stockAcrylamidePct: 30 });
assert.equal(mix.ok, true);
if (mix.ok) assert.ok(mix.resolving.acrylamideMl === 6 && mix.resolving.waterMl > 0);
const kda = computeTargetKdaSelector({ targetKda: 12 });
assert.equal(kda.ok && kda.bufferSystem, "Tris-Tricine");
const grad = computeGradientGelSolutions({ lowPct: 4, highPct: 15, totalGradientMl: 10, stockAcrylamidePct: 30 });
assert.equal(grad.ok && grad.perChamberMl, 5);
assert.equal(computeGradientGelSolutions({ lowPct: 12, highPct: 8, totalGradientMl: 10 }).ok, false);
console.log("1/1 sdspage-gel-casting-calc tests passed.");
