// Sweep 180 Lane E pins (UNRUN by lane; gate runs them).
import assert from "node:assert/strict";
import { computeDiafiltration } from "../../src/lib/protein-tff-a280";
import { fitVantHoff } from "../../src/lib/biophysics-thermo";

// Diafiltration: S=0 fully rejected => no clearance, required N infinite (null).
const rejected = computeDiafiltration({ v0Ml: 50, diavolumes: 5, sievingCoeff: 0, targetClearancePct: 99 });
assert.ok(rejected.ok);
assert.equal(rejected.retentionPct, 100);
assert.equal(rejected.clearancePct, 0);
assert.equal(rejected.requiredDiavolumes, null);
// S=1 freely permeable => retention exp(-N).
const permeable = computeDiafiltration({ v0Ml: 50, diavolumes: 5, sievingCoeff: 1, targetClearancePct: 99 });
assert.ok(permeable.ok);
assert.ok(Math.abs(permeable.clearancePct - (1 - Math.exp(-5)) * 100) < 1e-10);
assert.ok(permeable.requiredDiavolumes !== null && Math.abs(permeable.requiredDiavolumes - Math.log(100)) < 1e-10);
// S=0.5 => retention exp(-N/2), required N = ln(100)/0.5.
const half = computeDiafiltration({ v0Ml: 50, diavolumes: 5, sievingCoeff: 0.5, targetClearancePct: 99 });
assert.ok(half.ok);
assert.ok(Math.abs(half.retentionPct - Math.exp(-2.5) * 100) < 1e-10);

// van't Hoff driver: ΔH>0 and ΔS<0 is neither enthalpy- nor entropy-driven.
// Kd(T) from ΔH=+40 kJ/mol, ΔS=-20 J/(mol K): ln Kd = ΔH/(RT) - ΔS/R.
const R = 8.314462618;
const pts = [15, 25, 35].map((tempC) => {
  const t = tempC + 273.15;
  return { tempC, kdMolar: Math.exp(40000 / (R * t) + 20 / R) };
});
const vh = fitVantHoff(pts);
assert.ok(!("error" in vh));
assert.equal(vh.driver, "Neither (ΔH>0, ΔS<0)");

console.log("sweep180 lab-e: passed");
