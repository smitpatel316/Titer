import assert from "node:assert/strict";
import {
  computeItcDilution,
  computeItcThermo,
  computeWisemanC,
} from "../src/lib/itc-thermodynamics-calc";

let passed = 0;

// 1. Thermodynamic closure ΔG = ΔH - TΔS
const th = computeItcThermo({ kdNm: 100, deltaHKjMol: -45, tempC: 25 });
assert.equal(th.ok, true);
if (th.ok) {
  const tK = 298.15;
  const expectedDg = 8.314462618e-3 * tK * Math.log(100e-9);
  assert.ok(Math.abs(th.deltaGKjMol - expectedDg) < 1e-9);
  assert.ok(Math.abs(th.deltaGKjMol - (-45 - (tK * th.deltaSJmolK) / 1000)) < 1e-9);
  assert.equal(th.drivingForce, "Enthalpy-driven");
}
passed++;

// 2. Wiseman c-parameter & status bands
const wOpt = computeWisemanC({ stoichiometryN: 1, cellConcUm: 20, kdUm: 0.5 });
const wLow = computeWisemanC({ stoichiometryN: 1, cellConcUm: 10, kdUm: 5 });
const wHigh = computeWisemanC({ stoichiometryN: 1, cellConcUm: 100, kdUm: 0.05 });
assert.equal(wOpt.ok && wLow.ok && wHigh.ok, true);
if (wOpt.ok && wLow.ok && wHigh.ok) {
  assert.equal(wOpt.cValue, 40);
  assert.equal(wOpt.status, "Optimal (10–500)");
  assert.equal(wLow.status, "Low (<10, weak c)");
  assert.equal(wHigh.status, "High (>500, steep isotherm)");
}
passed++;

// 3. Final molar ratio & nmol/injection + strict rejections
const d = computeItcDilution({ cellVolUl: 200, injVolUl: 2, nInj: 20, cellConcUm: 20, syringeConcUm: 200 });
assert.equal(d.ok, true);
if (d.ok) {
  assert.ok(Math.abs(d.totalInjUl - 40) < 1e-9);
  assert.ok(Math.abs(d.finalMolarRatio - 2.0) < 1e-9);
  assert.ok(Math.abs(d.nmolPerInj - 0.4) < 1e-9);
}
assert.equal(computeItcThermo({ kdNm: 0, deltaHKjMol: -40, tempC: 25 }).ok, false);
assert.equal(computeWisemanC({ stoichiometryN: 0, cellConcUm: 20, kdUm: 1 }).ok, false);
assert.equal(computeItcDilution({ cellVolUl: -10, injVolUl: 2, nInj: 20, cellConcUm: 20, syringeConcUm: 200 }).ok, false);
passed++;

console.log(`itc-thermodynamics-calc: ${passed}/3 checks passed`);
