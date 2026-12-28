import assert from "node:assert/strict";
import { computeDilutionLinearity, computeElisaBackcalc, parseSignalsText } from "../src/lib/elisa-4pl-backcalc-calc";
let passed = 0;
// Signal at the asymptote midpoint back-calculates to EC50 exactly.
const mid = computeElisaBackcalc({ bottom: 0.05, top: 2.5, ec50: 100, hill: 1.1, signals: [(0.05 + 2.5) / 2], dilutionFactor: 10 });
assert.equal(mid.ok, true);
if (mid.ok) {
  assert.ok(Math.abs(mid.samples[0].concentration - 100) < 1e-9);
  assert.ok(Math.abs(mid.samples[0].corrected - 1000) < 1e-8);
}
passed++;
// Forward/inverse round trip at a known concentration.
const a = 0.1, d = 3, c = 50, b = 0.9, x = 25;
const y = d + (a - d) / (1 + (x / c) ** b);
const rt = computeElisaBackcalc({ bottom: a, top: d, ec50: c, hill: b, signals: [y] });
assert.equal(rt.ok, true);
if (rt.ok) assert.ok(Math.abs(rt.samples[0].concentration - x) < 1e-9);
passed++;
assert.equal(computeElisaBackcalc({ bottom: 0, top: 1, ec50: 10, hill: 1, signals: [1.5] }).ok, false);
const lin = computeDilutionLinearity({ expected: [100, 50, 25, 12.5], observed: [100, 50, 25, 12.5] });
assert.equal(lin.ok, true);
if (lin.ok) {
  assert.ok(Math.abs(lin.slope - 1) < 1e-12 && Math.abs(lin.rSquared - 1) < 1e-12);
  assert.equal(lin.meanRecoveryPct, 100);
  assert.equal(lin.allWithinBand, true);
}
assert.equal(parseSignalsText("1, x").ok, false);
passed++;
console.log(`elisa-4pl-backcalc-calc: ${passed}/3 checks passed`);
