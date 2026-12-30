// Sweep 190 Lane E pins (UNRUN at sweep time): residual defects in
// the merged sweep189 lab fixes + gate fixes. Display-zeroing
// siblings, PET zero endpoints, USP max-SD boundary, overflow
// siblings, and the ef46 A2 negative-pin restoration.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeSuv, computeSul, computePercistThreshold } from "../../src/lib/pet-suv-percist-calc";
import { computeFrapDiffusion, computeFrapMobileFraction } from "../../src/lib/frap-recovery-diffusion-calc";
import { computeBleachCorrection } from "../../src/lib/calcium-imaging-dff-calc";
import { computeSolventDoseLimit, computeSolventExposure } from "../../src/lib/residual-solvent-pde-limit-calc";
import { computeTabletTensileStrength } from "../../src/lib/tablet-friability-calc";
import { computeMaxSdForAv, computeContentUniformityAv } from "../../src/lib/usp905-content-uniformity-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const tableText = (r: { ok: boolean; tableData?: { rows: unknown[][] } }) =>
  JSON.stringify(r.tableData?.rows ?? []);

check("PET zero-valid measured endpoints are accepted", () => {
  const suv = computeSuv({ activityKbqMl: 0 });
  assert.ok(suv.ok && suv.suv === 0, "zero uptake SUV 0");
  const sul = computeSul({ suv: 0 });
  assert.ok(sul.ok && sul.sul === 0 && sul.lbmKg > 0, "SUL 0");
  const percist = computePercistThreshold({ lesionSulPeak: 0 });
  assert.ok(percist.ok && !percist.measurable && percist.threshold > 0, "lesion 0 below threshold");
  assert.ok(!computeSuv({ activityKbqMl: -1 }).ok, "negative activity refused");
});

check("USP max-SD boundary: max SD exactly 0 passes, not 'none'", () => {
  // Mean 83.5: |98.5 - 83.5| = 15 = L1, so SD 0 exactly passes.
  const msd = computeMaxSdForAv({ meanPct: 83.5, n: 10 });
  assert.ok(msd.ok && msd.maxSdPct === 0, "max SD is exactly 0");
  assert.ok(!tableText(msd).includes("none"), "table must not claim none/exceeds");
  const av = computeContentUniformityAv({ meanPct: 83.5, sdPct: 0, n: 10 });
  assert.ok(av.ok && av.acceptanceValue === 15 && av.passesL1, "AV at SD 0 passes L1");
  assert.ok(src("src/components/usp905-content-uniformity-dialog.tsx")
    .includes("r1.maxSdPct >= 0"), "dialog shows 0, not none");
});

check("overflow siblings: representable results, no spurious refusal/zero", () => {
  const suv = computeSuv({ activityKbqMl: 10, injectedMbq: 1e308, weightKg: 1e308 });
  assert.ok(suv.ok && Math.abs(suv.suv - 10) < 1e-12, "SUV huge dose/weight");
  const sul = computeSul({ suv: 2, weightKg: 70, bmi: 1e308 });
  assert.ok(sul.ok && sul.sul > 0 && sul.sul < 1e-300, "SUL huge BMI");
  const diff = computeFrapDiffusion({ halfTimeS: 1e200, bleachRadiusUm: 1e200 });
  assert.ok(diff.ok && Math.abs(diff.diffusionUm2S / 1e200 - 0.224) < 1e-12, "FRAP diffusion huge");
  const limit = computeSolventDoseLimit({ dailyDoseG: 1e308, pdeMgDay: 1e308 });
  assert.ok(limit.ok && Math.abs(limit.limitPpm - 1000) < 1e-9, "solvent dose limit huge");
  const exposure = computeSolventExposure({ measuredPpm: 1e6, dailyDoseG: 1e303, pdeMgDay: 5 });
  assert.ok(exposure.ok && Math.abs(exposure.exposureMgDay / 1e306 - 1) < 1e-12, "solvent exposure huge");
  const tensile = computeTabletTensileStrength({
    crushingForceN: 1e308, diameterMm: 1e-308, thicknessMm: 1e308,
  });
  // True value 2F/(pi D t) = 2e308/pi (D*t = 1); original pin said
  // 2/pi, caught on first execution. Relative check (value ~6.4e307).
  assert.ok(tensile.ok
    && Math.abs(tensile.tensileMpa / ((2 / Math.PI) * 1e308) - 1) < 1e-12,
  "tensile tiny diameter");
});

check("display-zeroing siblings: calc tables and dialogs", () => {
  const mobile = computeFrapMobileFraction({ fInfinity: 99.9968, fPre: 100, fPost: 20 });
  assert.ok(mobile.ok && tableText(mobile).includes("0.004000%"),
    "small immobile fraction visible");
  const bleach = computeBleachCorrection({ tauS: 60, observed: 0.004, timeS: 0 });
  assert.ok(bleach.ok && tableText(bleach).includes("0.004000"),
    "small corrected fluorescence visible");
  for (const rel of [
    "src/lib/frap-recovery-diffusion-calc.ts",
    "src/lib/calcium-imaging-dff-calc.ts",
    "src/lib/pet-suv-percist-calc.ts",
    "src/components/calcium-imaging-dff-dialog.tsx",
    "src/components/exosome-isolation-yield-dialog.tsx",
    "src/components/frap-recovery-diffusion-dialog.tsx",
    "src/components/residual-solvent-pde-limit-dialog.tsx",
  ]) {
    assert.ok(!src(rel).includes(".toFixed("), `${rel} must not display-zero small values`);
  }
});

check("ef46 A2 negative pins search literal caret spellings", () => {
  const checks = src("tests/checks.ts");
  assert.ok(checks.includes(`'indexOf("^' + 'A")'`),
    "store pin must search the literal caret-A spelling");
  assert.ok(checks.includes(`'"^' + '@probe"'`),
    "probe pin must search the literal caret-@ spelling");
  assert.ok(checks.includes("startsWith(`${id}^' + 'A`)"),
    "pair-filter pin must search the literal caret-A spelling");
});

console.log(`${passed}/5 sweep190 lane-e lab-audit checks passed.`);
