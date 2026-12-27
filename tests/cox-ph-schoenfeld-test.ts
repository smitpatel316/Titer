import assert from "node:assert/strict";
import { fitCoxSchoenfeldTest, parseCoxRows, type CoxPhRow } from "../src/stats/survival/cox-ph-schoenfeld-test";

// Check 1: Constant-HR cohort yields HR > 1.5 and pPhTest > 0.1
const phHold: CoxPhRow[] = [
  { time: 2, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
  { time: 5, event: 1, x: 0 }, { time: 6, event: 1, x: 1 },
  { time: 8, event: 1, x: 1 }, { time: 10, event: 0, x: 1 },
  { time: 12, event: 1, x: 0 }, { time: 15, event: 1, x: 0 },
  { time: 18, event: 1, x: 1 }, { time: 22, event: 1, x: 0 },
  { time: 26, event: 0, x: 0 }, { time: 30, event: 1, x: 0 },
];
const r1 = fitCoxSchoenfeldTest(phHold);
assert.equal(r1.ok, true);
assert.ok(r1.hr > 1.5, `hr=${r1.hr}`);
assert.ok(r1.pPhTest > 0.1, `pPh=${r1.pPhTest}`);
assert.equal(r1.phStatus, "PH Assumption Holds");

// Check 2: Crossing-hazard cohort violates PH (early deaths all x=1, late deaths all x=0? No, early x=1 then middle x=0 then late x=1 OR strong trend in Schoenfeld residuals!)
// Specifically: if x=1 has early events AND late survivors (U-shaped / crossing), residual x - xbar reverses over time!
const phViolate: CoxPhRow[] = [
  { time: 1, event: 1, x: 1 }, { time: 2, event: 1, x: 1 },
  { time: 3, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
  { time: 5, event: 1, x: 1 }, { time: 6, event: 1, x: 1 },
  { time: 20, event: 1, x: 0 }, { time: 22, event: 1, x: 0 },
  { time: 24, event: 1, x: 0 }, { time: 26, event: 1, x: 0 },
  { time: 28, event: 1, x: 0 }, { time: 30, event: 1, x: 0 },
  { time: 35, event: 0, x: 1 }, { time: 36, event: 0, x: 1 },
  { time: 37, event: 0, x: 1 }, { time: 38, event: 0, x: 1 },
];
const r2 = fitCoxSchoenfeldTest(phViolate);
assert.equal(r2.ok, true);
assert.ok(r2.pPhTest < 0.05, `expected PH violation p<0.05, got ${r2.pPhTest}`);
assert.equal(r2.phStatus, "PH Violated (Time-Varying HR)");

// Check 3: Validation guards
assert.equal(fitCoxSchoenfeldTest(phHold.slice(0, 6)).ok, false);
assert.equal(
  fitCoxSchoenfeldTest(phHold.map((r) => ({ ...r, x: 1 }))).ok,
  false,
);
assert.equal(parseCoxRows("0, 1, 1").ok, false);

console.log("cox-ph-schoenfeld-test: 3/3 checks passed");
