import assert from "node:assert/strict";
import {
  R_GAS,
  computeNernstGhk,
  fitArrhenius,
  fitVantHoff,
} from "../src/lib/biophysics-thermo";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Arrhenius fit recovers exact Ea = 50 kJ/mol and Q10 ≈ 1.93", () => {
  const pts = [15, 25, 35, 45].map((tempC) => ({
    tempC,
    rateK: 1e9 * Math.exp(-50000 / (R_GAS * (tempC + 273.15))),
  }));
  const res = fitArrhenius(pts);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.eaKjPerMol - 50) < 1e-8);
  assert.ok(Math.abs(res.rSquared - 1) < 1e-12);
  assert.ok(Math.abs(res.q10At25to35 - 1.93) < 0.02);
});

check("van 't Hoff fit recovers exact ΔH° = -40 kJ/mol and ΔS° = +20 J/(mol·K)", () => {
  const pts = [15, 25, 35].map((tempC) => {
    const t = tempC + 273.15;
    return { tempC, kdMolar: Math.exp((-40000 - t * 20) / (R_GAS * t)) };
  });
  const res = fitVantHoff(pts);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.deltaHKjPerMol + 40) < 1e-8);
  assert.ok(Math.abs(res.deltaSJPerMolK - 20) < 1e-8);
  assert.ok(Math.abs(res.deltaG25KjPerMol + 45.963) < 0.01);
  assert.equal(res.driver, "Enthalpy + Entropy");
});

check("Nernst/GHK membrane potential at 37°C and validation guards", () => {
  const res = computeNernstGhk({
    tempC: 37,
    kIn: 140,
    kOut: 4,
    naIn: 12,
    naOut: 145,
    clIn: 4,
    clOut: 110,
    pK: 1,
    pNa: 0.04,
    pCl: 0.45,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.eKMv - -95.0) < 0.2);
  assert.ok(Math.abs(res.eNaMv - 66.6) < 0.2);
  assert.ok(Math.abs(res.ghkVmMv - -74.7) < 0.2);

  assert.ok("error" in fitArrhenius([{ tempC: -300, rateK: 1 }, { tempC: 25, rateK: 2 }]));
  assert.ok(
    "error" in
      computeNernstGhk({ kIn: 0, kOut: 4, naIn: 12, naOut: 145, clIn: 4, clOut: 110 }),
  );
});

console.log(`biophysics-thermo: ${passed} passed`);
