import assert from "node:assert/strict";
import { computeCryoemParticleDensity, computeCryoemElectronDose, computeCtfNyquistPixel } from "../src/lib/cryoem-grid-blotting-calc";

const d = computeCryoemParticleDensity({ concMgMl: 1, mwKda: 500, iceThicknessNm: 50 });
assert.ok(d.ok && Math.abs(d.particlesPerUm2 - 60.22) < 0.1 && d.particlesPerHole > d.particlesPerUm2);
const dose = computeCryoemElectronDose({ doseRateEPerA2S: 15, exposureS: 3, frames: 40 });
assert.ok(dose.ok && dose.totalDoseEPerA2 === 45 && Math.abs(dose.dosePerFrame - 1.125) < 1e-9);
const nyq = computeCtfNyquistPixel({ pixelSizeA: 0.83, targetResolutionA: 3 });
assert.ok(nyq.ok && Math.abs(nyq.nyquistA - 1.66) < 1e-9 && nyq.samplingMargin > 1 && nyq.magnification > 50000);
assert.ok(!computeCryoemParticleDensity({ concMgMl: 0, mwKda: 500, iceThicknessNm: 50 }).ok);
console.log("1/1 cryoem-grid-blotting-calc tests passed.");
