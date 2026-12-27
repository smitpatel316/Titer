import assert from "node:assert/strict";
import {
  computeEnzymeActivity,
  computeEnzymeDilution,
  computeSaturationPlan,
  parseStrictFinite,
} from "../src/lib/enzyme-assay-prep";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("enzyme activity computes exact U/mL, U/mg, kcat, and mkat/kg", () => {
  const res = computeEnzymeActivity({
    deltaAbsPerMin: 0.0622,
    extinctionM: 6220,
    pathLengthCm: 1,
    assayVolumeMl: 1,
    enzymeVolumeMl: 0.05,
    proteinMgPerMl: 0.5,
    mwKda: 60,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.unitsPerMl - 0.2) < 1e-12);
  assert.ok(Math.abs(res.specificActivityUPerMg - 0.4) < 1e-12);
  assert.ok(Math.abs(res.kcatPerSec - 0.4) < 1e-12);
  assert.ok(Math.abs(res.mkatPerKg - (0.4 * 1000) / 60) < 1e-10);
});

check("saturation plan computes required [S], kcat/Km, and diffusion-limit flag", () => {
  const standard = computeSaturationPlan({ kmMicroMolar: 50, kcatPerSec: 100, targetFracVmax: 0.9 });
  assert.ok(standard.ok);
  assert.ok(Math.abs(standard.foldKm - 9) < 1e-12);
  assert.ok(Math.abs(standard.requiredSubstrateMicroMolar - 450) < 1e-12);
  assert.ok(Math.abs(standard.catalyticEfficiencyPerMPerSec - 2e6) < 1e-4);
  assert.equal(standard.nearDiffusionLimit, false);

  const fast = computeSaturationPlan({ kmMicroMolar: 10, kcatPerSec: 5000, targetFracVmax: 0.95 });
  assert.ok(fast.ok);
  assert.equal(fast.nearDiffusionLimit, true);
});

check("stock dilution computes volumes, warns <1 uL, and strict parsing rejects blank/bad input", () => {
  const d1 = computeEnzymeDilution({ stockConc: 1000, targetConc: 50, finalVolumeUl: 200, unit: "nM" });
  assert.ok(d1.ok);
  assert.ok(Math.abs(d1.stockVolumeUl - 10) < 1e-12);
  assert.ok(Math.abs(d1.bufferVolumeUl - 190) < 1e-12);
  assert.equal(d1.lowPipetteVolumeWarning, false);

  const dLow = computeEnzymeDilution({ stockConc: 10000, targetConc: 10, finalVolumeUl: 100, unit: "nM" });
  assert.ok(dLow.ok);
  assert.ok(Math.abs(dLow.stockVolumeUl - 0.1) < 1e-12);
  assert.equal(dLow.lowPipetteVolumeWarning, true);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(parseStrictFinite("   "), null);
  assert.equal(parseStrictFinite("NaN"), null);
  assert.equal(computeEnzymeDilution({ stockConc: 50, targetConc: 100, finalVolumeUl: 100, unit: "nM" }).ok, false);
  assert.equal(computeSaturationPlan({ kmMicroMolar: 10, kcatPerSec: 10, targetFracVmax: 1 }).ok, false);
  assert.equal(
    computeEnzymeActivity({
      deltaAbsPerMin: 0,
      extinctionM: 6220,
      pathLengthCm: 1,
      assayVolumeMl: 1,
      enzymeVolumeMl: 0.05,
      proteinMgPerMl: 0.5,
      mwKda: 60,
    }).ok,
    false,
  );
});

console.log(`enzyme-assay-prep: ${passed} passed`);
