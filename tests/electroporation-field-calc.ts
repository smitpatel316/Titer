/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeCuvetteScaling,
  computeElectroporationField,
  computeElectroporationHeating,
} from "../src/lib/electroporation-field-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("electric field, RC time constant, and capacitor energy", () => {
  const res = computeElectroporationField({
    voltageV: 1800,
    gapMm: 1,
    capacitanceUf: 25,
    resistanceOhm: 200,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.fieldKvCm - 18) < 1e-9);
  assert.ok(Math.abs(res.tauMs - 5.0) < 1e-9);
  assert.ok(Math.abs(res.energyJ - 40.5) < 1e-9);
});

check("pulse heating classification and cuvette scaling", () => {
  const safe = computeElectroporationHeating({ energyJ: 1.0, volumeUl: 100 });
  assert.ok(safe.ok);
  assert.equal(safe.verdict, "Safe");

  const risk = computeElectroporationHeating({ energyJ: 10.0, volumeUl: 100 });
  assert.ok(risk.ok);
  assert.equal(risk.verdict, "Thermal Risk");

  const scale = computeCuvetteScaling({
    sourceVoltageV: 1800,
    sourceGapMm: 1,
    targetGapMm: 2,
    sourceVolumeUl: 40,
  });
  assert.ok(scale.ok);
  assert.equal(scale.targetVoltageV, 3600);
  assert.equal(scale.scaledVolumeUl, 80);
});

check("rejects non-positive geometry or electrical values", () => {
  assert.ok(!computeElectroporationField({ voltageV: 1800, gapMm: 0, capacitanceUf: 25, resistanceOhm: 200 }).ok);
  assert.ok(!computeElectroporationHeating({ energyJ: -1, volumeUl: 100 }).ok);
  assert.ok(!computeCuvetteScaling({ sourceVoltageV: 500, sourceGapMm: 1, targetGapMm: -2 }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
