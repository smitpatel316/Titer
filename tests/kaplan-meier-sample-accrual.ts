/// <reference types="node" />
import assert from "node:assert/strict";
import { computeLachinFoulkesAccrual } from "../src/stats/survival/kaplan-meier-sample-accrual";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Schoenfeld/Lachin-Foulkes events and accrual-adjusted sample size", () => {
  const res = computeLachinFoulkesAccrual({
    medianControl: 12,
    hazardRatio: 0.7,
    accrualMonths: 24,
    followUpMonths: 12,
    alpha: 0.05,
    power: 0.8,
  });
  assert.ok(res.ok);
  // Schoenfeld D ≈ 247 for HR=0.7, alpha=0.05, power=0.80, 1:1
  assert.ok(res.requiredEvents >= 245 && res.requiredEvents <= 250, `Got D=${res.requiredEvents}`);
  assert.ok(res.totalN > res.requiredEvents);
  assert.ok(res.pEventControl > res.pEventTreatment);
});

check("dropout increases required N and bad HR=1 rejected", () => {
  const noDrop = computeLachinFoulkesAccrual({ medianControl: 12, hazardRatio: 0.7, accrualMonths: 24, followUpMonths: 12, dropoutRatePerMonth: 0 });
  const withDrop = computeLachinFoulkesAccrual({ medianControl: 12, hazardRatio: 0.7, accrualMonths: 24, followUpMonths: 12, dropoutRatePerMonth: 0.02 });
  assert.ok(noDrop.ok && withDrop.ok && withDrop.totalN > noDrop.totalN);

  assert.ok(!computeLachinFoulkesAccrual({ medianControl: 12, hazardRatio: 1, accrualMonths: 12, followUpMonths: 12 }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
