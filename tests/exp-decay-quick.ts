import assert from "node:assert/strict";
import { fitExponentialDecay } from "../src/stats/xy/exp-decay-quick";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("recovers exact one-phase decay (y0=110, plateau=10, k=0.4)", () => {
  const times = [0, 1, 2, 4, 6, 10, 16];
  const pts = times.map((t) => ({ time: t, value: 10 + 100 * Math.exp(-0.4 * t) }));
  const fit = fitExponentialDecay(pts);
  assert.ok(!("error" in fit));
  assert.ok(Math.abs(fit.y0 - 110) < 0.1, `got y0=${fit.y0}`);
  assert.ok(Math.abs(fit.plateau - 10) < 0.1, `got plateau=${fit.plateau}`);
  assert.ok(Math.abs(fit.k - 0.4) < 0.005, `got k=${fit.k}`);
  assert.ok(Math.abs(fit.halfLife - Math.LN2 / 0.4) < 0.02);
  assert.ok(fit.rSquared > 0.99999);
});

check("fixPlateauZero computes exact AUC0-inf and refuses insufficient points", () => {
  const times = [0, 1, 2, 4, 8];
  const pts = times.map((t) => ({ time: t, value: 100 * Math.exp(-0.5 * t) }));
  const fit = fitExponentialDecay(pts, { fixPlateauZero: true });
  assert.ok(!("error" in fit));
  assert.equal(fit.plateau, 0);
  assert.ok(Math.abs((fit.aucZeroInf ?? 0) - 200) < 1);

  assert.ok("error" in fitExponentialDecay(pts.slice(0, 2), { fixPlateauZero: true }));
  assert.ok("error" in fitExponentialDecay(pts.slice(0, 3), { fixPlateauZero: false }));
});

console.log(`\n${passed}/2 checks passed.`);
