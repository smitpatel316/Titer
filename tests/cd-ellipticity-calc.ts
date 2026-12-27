import assert from "node:assert/strict";
import {
  computeCdMre,
  computeCdRatio222To208,
  computeHelixScholtzBaldwin,
} from "../src/lib/cd-ellipticity-calc";

let passed = 0;

// 1. Exact MRE, molar ellipticity, and delta epsilon
const m = computeCdMre({
  thetaMdeg: -22,
  mwDa: 11000,
  nResidues: 100,
  concMgMl: 0.1,
  pathCm: 0.1,
});
assert.equal(m.ok, true);
if (m.ok) {
  assert.equal(m.mrwDa, 110);
  assert.ok(Math.abs(m.mre - -24200) < 1e-6);
  assert.ok(Math.abs(m.molarEllipticity - -2420000) < 1e-4);
  assert.ok(Math.abs(m.deltaEpsilon - -24200 / 3298) < 1e-9);
}
passed++;

// 2. Exact Scholtz-Baldwin % alpha-helix including 100% and 0% boundaries
const h100 = computeHelixScholtzBaldwin({ mre222: -39000, nResidues: 100, tempC: 25 });
const h0 = computeHelixScholtzBaldwin({ mre222: 640 - 45 * 25, nResidues: 100, tempC: 25 });
const hClamp = computeHelixScholtzBaldwin({ mre222: -50000, nResidues: 100, tempC: 25 });
assert.equal(h100.ok, true);
assert.equal(h0.ok, true);
assert.equal(hClamp.ok, true);
if (h100.ok && h0.ok && hClamp.ok) {
  assert.ok(Math.abs(h100.clampedPct - 100) < 1e-9);
  assert.ok(Math.abs(h0.clampedPct - 0) < 1e-9);
  assert.equal(hClamp.clampedPct, 100);
}
passed++;

// 3. 222/208 ratio, HT voltage flag, and strict invalid rejections
const r1 = computeCdRatio222To208({ theta222: -21, theta208: -20, htVoltageV: 420 });
const r2 = computeCdRatio222To208({ theta222: -10, theta208: -20, htVoltageV: 750 });
assert.equal(r1.ok, true);
assert.equal(r2.ok, true);
if (r1.ok && r2.ok) {
  assert.ok(Math.abs(r1.ratio222To208 - 1.05) < 1e-9);
  assert.equal(r1.conformation, "Coiled-coil / interacting helices");
  assert.equal(r1.htStatus, "Optimal (<600 V)");
  assert.equal(r2.conformation, "Low / mixed helicity");
  assert.equal(r2.htStatus, "Saturated (>700 V)");
}
assert.equal(computeCdMre({ thetaMdeg: -10, mwDa: 11000, nResidues: 100, concMgMl: 0, pathCm: 0.1 }).ok, false);
assert.equal(computeHelixScholtzBaldwin({ mre222: -20000, nResidues: 2, tempC: 25 }).ok, false);
assert.equal(computeCdRatio222To208({ theta222: -10, theta208: 0, htVoltageV: 500 }).ok, false);
passed++;

console.log(`cd-ellipticity-calc: ${passed}/3 checks passed`);
