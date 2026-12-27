import assert from "node:assert/strict";
import {
  fitCircularLinear,
  parseCircularLinearRows,
} from "../src/stats/xy/circular-linear-regression";

// Check 1: Exact recovery of y = 10 + 4*cos(theta - 60 deg)
const degPairs = Array.from({ length: 12 }, (_, i) => {
  const angle = i * 30;
  const rad = ((angle - 60) * Math.PI) / 180;
  return { angle, y: 10 + 4 * Math.cos(rad) };
});
const fitDeg = fitCircularLinear(degPairs, "deg");
assert.equal(fitDeg.ok, true);
assert.ok(Math.abs(fitDeg.amplitude - 4) < 1e-9);
assert.ok(Math.abs(fitDeg.acrophaseDeg - 60) < 1e-6);
assert.ok(fitDeg.r2 > 0.999999);
assert.ok(fitDeg.pValue < 1e-6);

// Check 2: Radian mode equivalence
const radPairs = degPairs.map((p) => ({ angle: (p.angle * Math.PI) / 180, y: p.y }));
const fitRad = fitCircularLinear(radPairs, "rad");
assert.equal(fitRad.ok, true);
assert.ok(Math.abs(fitRad.amplitude - fitDeg.amplitude) < 1e-9);
assert.ok(Math.abs(fitRad.acrophaseDeg - fitDeg.acrophaseDeg) < 1e-9);

// Check 3: Validation guards
assert.equal(fitCircularLinear(degPairs.slice(0, 4), "deg").ok, false);
assert.equal(
  fitCircularLinear(
    degPairs.map((p) => ({ ...p, y: 5 })),
    "deg",
  ).ok,
  false,
);
assert.equal(parseCircularLinearRows("bad, data").ok, false);

console.log("circular-linear-regression: 3/3 checks passed");
