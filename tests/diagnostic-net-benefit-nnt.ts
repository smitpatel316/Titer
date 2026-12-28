/// <reference types="node" />
import assert from "node:assert/strict";
import { computeScreeningNns, computeThresholdUtility } from "../src/stats/column/diagnostic-net-benefit-nnt";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Screening NNS and threshold utility net-benefit identities", () => {
  const s = computeScreeningNns({ prevalence: 0.05, sensitivity: 0.9, specificity: 0.85 });
  assert.ok(s.ok && Math.abs(s.nnsDetectOne - 1 / 0.045) < 1e-12 && s.ppv > 0.2 && s.npv > 0.99);
  const u = computeThresholdUtility({ prevalence: 0.05, sensitivity: 0.9, specificity: 0.85, thresholdProb: 0.1 });
  assert.ok(u.ok && u.netBenefitModel > u.netBenefitTreatAll && u.interventionsAvoidedPer100 > 0);
  assert.equal(computeScreeningNns({ prevalence: 1, sensitivity: 0.9, specificity: 0.9 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
