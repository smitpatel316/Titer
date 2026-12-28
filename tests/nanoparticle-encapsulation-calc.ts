import assert from "node:assert/strict";
import {
  computeEncapsulationLoading,
  computeKorsmeyerPeppas,
  computeNanoparticleDose,
  parseReleaseProfileText,
} from "../src/lib/nanoparticle-encapsulation-calc";

// 1. EE% and DL% exact
const ee = computeEncapsulationLoading({ totalDrugMg: 10, freeDrugMg: 1.5, carrierMg: 76.5 });
assert.equal(ee.ok, true);
assert.ok(Math.abs(ee.encapsulatedMg - 8.5) < 1e-12);
assert.ok(Math.abs(ee.eePct - 85) < 1e-12);
assert.ok(Math.abs(ee.dlPct - 10) < 1e-12);
assert.equal(computeEncapsulationLoading({ totalDrugMg: 10, freeDrugMg: 12, carrierMg: 50 }).ok, false);

// 2. Korsmeyer-Peppas exact power-law recovery (ignores > 0.60 points)
const kTrue = 0.12;
const nTrue = 0.55;
const pts = [1, 2, 4, 8, 12, 16, 48].map((t) => ({
  timeH: t,
  fracReleased: Math.min(0.95, kTrue * Math.pow(t, nTrue)),
}));
const kp = computeKorsmeyerPeppas({ points: pts });
assert.equal(kp.ok, true);
assert.ok(Math.abs(kp.nExponent - nTrue) < 1e-9);
assert.ok(Math.abs(kp.kConstant - kTrue) < 1e-9);
assert.ok(kp.r2 > 0.9999);
assert.equal(kp.mechanism, "Anomalous (non-Fickian, sphere)");

// 3. Dose & parser
const dose = computeNanoparticleDose({ doseMgKg: 5, subjectMassKg: 0.02, stockConcMgMl: 1, batchDrugMg: 8.5, dlPct: 10 });
assert.equal(dose.ok, true);
assert.ok(Math.abs(dose.injVolUl - 100) < 1e-9);
assert.equal(dose.maxDosesPerBatch, 85);
assert.ok(Math.abs(dose.carrierDoseMgKg - 45) < 1e-9);
assert.equal(parseReleaseProfileText("t, f\n1, 0.1\n2, 0.2\n4, 0.3").ok, true);
assert.equal(parseReleaseProfileText("NaN, 0.1\n2, 0.2\n4, 0.3").ok, false);

console.log("nanoparticle-encapsulation-calc: 3/3 checks passed");
