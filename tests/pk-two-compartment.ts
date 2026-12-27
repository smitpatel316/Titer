import assert from "node:assert/strict";
import { fitPkTwoCompartment, parsePkProfile } from "../src/stats/xy/pk-two-compartment";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact 2-compartment profile recovers macro/micro constants and Vss identity", () => {
  const points = [0.25, 0.5, 1, 2, 4, 8, 12, 24].map((time) => ({
    time,
    conc: 80 * Math.exp(-time) + 20 * Math.exp(-0.1 * time),
  }));
  const res = fitPkTwoCompartment({ dose: 100, points });
  assert.ok(res.ok);
  assert.equal(res.recommendedModel, "2-Compartment");
  assert.ok(Math.abs(res.twoComp.a - 80) < 0.5);
  assert.ok(Math.abs(res.twoComp.alpha - 1.0) < 1e-2);
  assert.ok(Math.abs(res.twoComp.b - 20) < 0.5);
  assert.ok(Math.abs(res.twoComp.beta - 0.1) < 1e-2);
  assert.ok(Math.abs(res.twoComp.cl - 100 / 280) < 1e-3);
  assert.ok(Math.abs(res.twoComp.vc - 1.0) < 1e-2);
  assert.ok(Math.abs(res.twoComp.vss - 2.6531) < 1e-2);
  const vssIdentity = res.twoComp.vc * (1 + res.twoComp.k12 / res.twoComp.k21);
  assert.ok(Math.abs(res.twoComp.vss - vssIdentity) < 1e-6);
});

check("mono-exponential 1-compartment profile selects 1-Compartment via AICc", () => {
  const points = [0.5, 1, 2, 4, 8, 12, 16].map((time) => ({
    time,
    conc: 50 * Math.exp(-0.2 * time),
  }));
  const res = fitPkTwoCompartment({ dose: 100, points });
  assert.ok(res.ok);
  assert.equal(res.recommendedModel, "1-Compartment");
  assert.ok(Math.abs(res.oneComp.ke - 0.2) < 1e-10);
});

check("rejects <6 points, non-positive conc, non-increasing time, dose<=0, blank input", () => {
  assert.equal(parsePkProfile("1, 10\n2, 8\n3, 6\n4, 4\n5, 2").ok, false);
  assert.equal(parsePkProfile("1, 10\n2, \n3, 6\n4, 4\n5, 2\n6, 1").ok, false);
  const pts = [1, 2, 3, 4, 5, 6].map((time) => ({ time, conc: 10 * Math.exp(-0.2 * time) }));
  assert.equal(fitPkTwoCompartment({ dose: 0, points: pts }).ok, false);
  const badC = [...pts];
  badC[2] = { time: 3, conc: 0 };
  assert.equal(fitPkTwoCompartment({ dose: 100, points: badC }).ok, false);
});

console.log(`pk-two-compartment: ${passed} passed`);
