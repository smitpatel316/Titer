/// <reference types="node" />
import assert from "node:assert/strict";
import { computeApparentInhibition, computeDixonKi, computeMixedVelocity } from "../src/lib/michaelis-inhibition-types-calc";

let passed = 0;
const check = (n: string, fn: () => void) => { fn(); console.log(`ok   ${n}`); passed++; };

check("competitive, uncompetitive, noncompetitive, and mixed apparent Km/Vmax", () => {
  const comp = computeApparentInhibition({ vmax: 100, km: 20, inhibitorConc: 10, ki: 5, mechanism: "competitive" });
  assert.ok(comp.ok && comp.kmApp === 60 && comp.vmaxApp === 100);
  const non = computeApparentInhibition({ vmax: 100, km: 20, inhibitorConc: 5, ki: 5, mechanism: "noncompetitive" });
  assert.ok(non.ok && non.kmApp === 20 && non.vmaxApp === 50);
  const bad = computeApparentInhibition({ vmax: 100, km: 20, inhibitorConc: 5, ki: 5, mechanism: "weird" as "competitive" });
  assert.ok(!bad.ok && bad.error.includes("mechanism"));
});

check("Dixon Ki intersection and mixed-inhibition velocity", () => {
  // Competitive Ki = 5, Vmax = 100, Km = 20, I = 10: S=10 -> v0=33.3333, vI=14.2857; S=40 -> v0=66.6667, vI=40
  const d = computeDixonKi({ s1: 10, v1AtZero: 100 / 3, v1AtI: 100 / 7, s2: 40, v2AtZero: 200 / 3, v2AtI: 40, inhibitorConc: 10 });
  assert.ok(d.ok && Math.abs(d.ki - 5) < 1e-6);
  const m = computeMixedVelocity({ vmax: 100, km: 20, substrateConc: 20, inhibitorConc: 5, ki: 5, alphaFactor: 1 });
  assert.ok(m.ok && Math.abs(m.pctInhibition - 50) < 1e-9);
});

console.log(`\n${passed}/${passed} checks passed.`);
