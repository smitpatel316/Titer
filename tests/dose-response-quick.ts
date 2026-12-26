import assert from "node:assert/strict";
import { fitDoseResponse4PL } from "../src/stats/xy/dose-response-quick";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("recovers exact 4PL inhibition curve (IC50=50, Hill=-1.2, Bottom=5, Top=95)", () => {
  const concs = [0.5, 1, 5, 15, 50, 150, 500, 1500, 5000];
  const points = concs.map((c) => {
    const lx = Math.log10(c);
    const y = 5 + (95 - 5) / (1 + 10 ** ((Math.log10(50) - lx) * -1.2));
    return { conc: c, response: y };
  });
  const fit = fitDoseResponse4PL(points);
  assert.ok(!("error" in fit));
  assert.equal(fit.direction, "inhibition");
  assert.ok(Math.abs(fit.ec50 - 50) < 0.1, `expected IC50=50, got ${fit.ec50}`);
  assert.ok(Math.abs(fit.hillSlope - -1.2) < 0.01, `expected Hill=-1.2, got ${fit.hillSlope}`);
  assert.ok(Math.abs(fit.bottom - 5) < 0.1);
  assert.ok(Math.abs(fit.top - 95) < 0.1);
  assert.ok(fit.rSquared > 0.99999);
});

check("recovers stimulation curve with log10 X and refuses invalid inputs", () => {
  const logXs = [-9, -8.5, -8, -7.5, -7, -6.5, -6, -5];
  const points = logXs.map((lx) => ({
    conc: lx,
    response: 10 + 80 / (1 + 10 ** ((-7 - lx) * 1.0)),
  }));
  const fit = fitDoseResponse4PL(points, { useLogX: true });
  assert.ok(!("error" in fit));
  assert.equal(fit.direction, "stimulation");
  assert.ok(Math.abs(fit.logEC50 - -7) < 0.01);
  assert.ok(Math.abs(fit.pEC50 - 7) < 0.01);

  assert.ok("error" in fitDoseResponse4PL(points.slice(0, 4)));
  assert.ok("error" in fitDoseResponse4PL([{ conc: 0, response: 1 }, ...points.slice(1)]));
});

check("sweep176 A6: RMSE is sqrt(SSE/n); <4 distinct concentrations refused", () => {
  const concs = [1, 10, 50, 250, 1250];
  const points = concs.map((c, i) => ({
    conc: c,
    response: 5 + 90 / (1 + 10 ** ((Math.log10(50) - Math.log10(c)) * -1.2)) + (i === 2 ? 4 : 0),
  }));
  const fit = fitDoseResponse4PL(points);
  assert.ok(!("error" in fit));
  assert.ok(fit.rmse > 0 && fit.residualSd > fit.rmse);
  // n = 5, df = 1: rmse = residualSd * sqrt(df / n).
  assert.ok(Math.abs(fit.rmse - fit.residualSd * Math.sqrt(1 / 5)) < 1e-12);
  assert.equal(fit.direction, "inhibition");
  const sameConc = Array.from({ length: 5 }, (_, i) => ({ conc: 10, response: 10 + i * 20 }));
  assert.ok("error" in fitDoseResponse4PL(sameConc));
  const threeDistinct = [1, 1, 10, 10, 100].map((c, i) => ({ conc: c, response: 10 + i * 20 }));
  assert.ok("error" in fitDoseResponse4PL(threeDistinct));
});

console.log(`\n${passed}/${passed} checks passed.`);
