/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeTostBioequivN,
  computeTostParallelN,
  computeTostProportionN,
} from "../src/stats/column/power-equivalence-tost-n";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("TOST parallel means sample size achieves target power", () => {
  const res = computeTostParallelN({ sd: 10, margin: 5, trueDiff: 0, alpha: 0.05, power: 0.8 });
  assert.ok(res.ok);
  assert.ok(res.achievedPower >= 0.8);
  assert.ok(res.nPerArm >= 60 && res.nPerArm <= 80, `Got n=${res.nPerArm}`);
});

check("2x2 crossover BE (CV=25%, GMR=0.95) gives standard ~28 subjects", () => {
  const res = computeTostBioequivN({ intraCvPct: 25, gmr: 0.95, alpha: 0.05, power: 0.8 });
  assert.ok(res.ok);
  assert.ok(res.totalN % 2 === 0);
  assert.ok(res.totalN >= 24 && res.totalN <= 36, `Got N=${res.totalN}`);
  assert.ok(res.achievedPower >= 0.8);
});

check("two-proportion TOST and invalid margin guard", () => {
  const prop = computeTostProportionN({ p1: 0.7, p2: 0.7, margin: 0.15, alpha: 0.05, power: 0.8 });
  assert.ok(prop.ok && prop.achievedPower >= 0.8);

  assert.ok(!computeTostParallelN({ sd: 10, margin: 5, trueDiff: 6 }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
