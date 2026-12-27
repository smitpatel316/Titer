import assert from "node:assert/strict";
import {
  PROTON_MASS,
  computeChargeDeconvolution,
  computePeptideProperties,
  computePpmMassError,
  parseStrictFinite,
} from "../src/lib/mass-spec-peptide";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("GG and Angiotensin II (DRVYIHPF) compute exact monoisotopic masses, m/z, and pI", () => {
  const gg = computePeptideProperties({ sequence: "GG" });
  assert.ok(gg.ok);
  assert.ok(Math.abs(gg.monoisotopicMassDa - 132.053492) < 1e-5);
  assert.ok(Math.abs(gg.mzSeries[0].mz - (gg.monoisotopicMassDa + PROTON_MASS)) < 1e-10);
  assert.ok(Math.abs(gg.mzSeries[1].mz - (gg.monoisotopicMassDa + 2 * PROTON_MASS) / 2) < 1e-10);

  const ang = computePeptideProperties({ sequence: "DRVYIHPF" });
  assert.ok(ang.ok);
  assert.ok(Math.abs(ang.monoisotopicMassDa - 1045.5345) < 1e-3);
  assert.ok(ang.isoelectricPoint > 6.0 && ang.isoelectricPoint < 8.5);
});

check("charge deconvolution recovers z=+10 and neutral mass 10000 Da", () => {
  const d = computeChargeDeconvolution({ mzHigh: 1001.0073, mzLow: 910.0982 });
  assert.ok(d.ok);
  assert.equal(d.chargeZ, 10);
  assert.ok(Math.abs(d.neutralMassDa - 10000) < 0.01);
});

check("ppm error checks pass/fail tolerance and rejects invalid sequences/inputs", () => {
  const pass = computePpmMassError({ observedMz: 500.002, theoreticalMz: 500.0, tolerancePpm: 5 });
  assert.ok(pass.ok);
  assert.ok(Math.abs(pass.ppmError - 4.0) < 1e-10);
  assert.equal(pass.withinTolerance, true);

  const fail = computePpmMassError({ observedMz: 500.006, theoreticalMz: 500.0, tolerancePpm: 5 });
  assert.ok(fail.ok);
  assert.equal(fail.withinTolerance, false);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computePeptideProperties({ sequence: "BZX" }).ok, false);
  assert.equal(computeChargeDeconvolution({ mzHigh: 500, mzLow: 600 }).ok, false);
});

console.log(`mass-spec-peptide: ${passed} passed`);
