import assert from "node:assert/strict";
import {
  computeDeltaTmShift,
  computeDsfMeltTm,
  computeDsfVanthoff,
  parseDsfCurveText,
} from "../src/lib/thermal-shift-dsf-calc";

// 1. Exact Boltzmann Tm recovery
const pts = [45, 48, 51, 53, 55, 57, 59, 62, 65].map((t) => ({
  tempC: t,
  fluorescence: 100 + 500 / (1 + Math.exp((55 - t) / 1.5)),
}));
const fit = computeDsfMeltTm({ points: pts });
assert.equal(fit.ok, true);
assert.ok(Math.abs(fit.tmBoltzmannC - 55) < 0.15);
assert.ok(fit.r2 > 0.9999);

// 2. Delta Tm shift classification
const dt = computeDeltaTmShift({ apoTmC: 55, ligandTmC: 60.5, ligandConcUm: 10 });
assert.equal(dt.ok, true);
assert.ok(Math.abs(dt.deltaTmC - 5.5) < 1e-12);
assert.equal(dt.classification, "Strong stabilization");

// 3. van 't Hoff & parser
const vh = computeDsfVanthoff({ tmC: 55, slopeK: 1.5 });
assert.equal(vh.ok, true);
assert.ok(vh.deltaHKjMol > 500 && vh.deltaHKjMol < 700); // R*Tm^2/k, not 4x
assert.equal(parseDsfCurveText("NaN, 100\n50,200\n52,300\n54,400\n56,500\n58,600").ok, false);

console.log("thermal-shift-dsf-calc: 3/3 checks passed");
