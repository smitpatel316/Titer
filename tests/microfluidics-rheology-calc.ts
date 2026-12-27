import assert from "node:assert/strict";
import {
  computeChannelShear,
  computePecletMixing,
  computeReynoldsFlow,
  parseStrictFinite,
} from "../src/lib/microfluidics-rheology-calc";

// Check 1: Rectangular slit shear stress matches 6*mu*Q/(w*h^2) exactly
const shear = computeChannelShear({
  widthUm: 1000,
  heightUm: 100,
  flowRateUlMin: 60,
  viscosityCp: 1,
});
assert.equal(shear.ok, true);
assert.ok(Math.abs(shear.tauPa - 0.6) < 1e-9, `expected 0.6 Pa, got ${shear.tauPa}`);
assert.ok(Math.abs(shear.tauDynCm2 - 6.0) < 1e-9, `expected 6.0 dyn/cm^2, got ${shear.tauDynCm2}`);
assert.ok(Math.abs(shear.velMmSec - 10.0) < 1e-9, `expected 10 mm/s, got ${shear.velMmSec}`);
assert.equal(parseStrictFinite("  "), null);
assert.equal(parseStrictFinite("Infinity"), null);
assert.equal(parseStrictFinite("42.5"), 42.5);

// Check 2: Reynolds laminar vs turbulent classification & hydraulic diameter
const reLam = computeReynoldsFlow({
  widthUm: 1000,
  heightUm: 100,
  flowRateUlMin: 60,
  viscosityCp: 1,
  densityKgM3: 1000,
});
assert.equal(reLam.ok, true);
assert.equal(reLam.regime, "Laminar");
assert.ok(Math.abs(reLam.dhUm - 2000 / 11) < 1e-9);
assert.ok(reLam.reynolds > 1.8 && reLam.reynolds < 1.85);

const reTurb = computeReynoldsFlow({
  widthUm: 1000,
  heightUm: 1000,
  flowRateUlMin: 300_000,
  viscosityCp: 1,
  densityKgM3: 1000,
});
assert.equal(reTurb.ok, true);
assert.equal(reTurb.regime, "Turbulent");

// Check 3: Peclet mixing & validation guards
const pe = computePecletMixing({
  widthUm: 1000,
  heightUm: 100,
  flowRateUlMin: 60,
  diffusivityUm2Sec: 500,
});
assert.equal(pe.ok, true);
assert.ok(pe.peclet > 3600 && pe.peclet < 3700);
assert.ok(Math.abs(pe.diffTimeSec - 250) < 1e-9);
assert.ok(Math.abs(pe.mixingLengthMm - 2500) < 1e-9);

assert.equal(
  computeChannelShear({ widthUm: 0, heightUm: 100, flowRateUlMin: 60, viscosityCp: 1 }).ok,
  false,
);
assert.equal(
  computeReynoldsFlow({
    widthUm: 1000,
    heightUm: 100,
    flowRateUlMin: 60,
    viscosityCp: 1,
    densityKgM3: -1,
  }).ok,
  false,
);
assert.equal(
  computePecletMixing({
    widthUm: 1000,
    heightUm: 100,
    flowRateUlMin: 60,
    diffusivityUm2Sec: 0,
  }).ok,
  false,
);

console.log("microfluidics-rheology-calc: 3/3 checks passed");
