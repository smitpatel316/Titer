// Sweep 200 pins (display honesty): BMI healthy-max/class boundary,
// urine threshold display, display-zeroing of small nonzero values,
// z percentile tails, ultrapure implausible resistivity, fractional
// tablet supply, thaw-gate at-limit wording. UNRUN at sweep time.
import assert from "node:assert/strict";
import { computeBmiCalc, computeBmiHealthyRange } from "../../src/lib/bmi-adult-class-check-calc";
import { computeUriRate } from "../../src/lib/urine-output-oliguria-check-calc";
import { computeAucFromDose } from "../../src/lib/auc-dose-clearance-check-calc";
import { computeConTds, computeConUltrapureGate } from "../../src/lib/conductivity-tds-water-qc-calc";
import { computeZscZ } from "../../src/lib/zscore-reference-check-calc";
import { computeTabSupply } from "../../src/lib/tablet-splitting-dose-check-calc";
import { computeAliThawGate } from "../../src/lib/aliquot-freeze-thaw-planner-calc";
import { computeBanNearest } from "../../src/lib/dose-banding-check-calc";

const range = computeBmiHealthyRange({ heightCm: 175 });
assert.ok(range.ok && Math.abs(range.maxKg - 25 * 1.75 * 1.75) < 1e-9, "healthy max = BMI 25 boundary");
const bmi = computeBmiCalc({ weightKg: 24.96 * 1.75 * 1.75, heightCm: 175 });
assert.ok(bmi.ok && /Healthy/.test(bmi.classification) && bmi.tableData.rows[0][1] === "24.96", "BMI display does not round across class boundary");
const uri = computeUriRate({ volumeMl: 0.499 * 70 * 6, hours: 6, weightKg: 70 });
assert.ok(uri.ok && /OLIGURIA/.test(uri.status) && uri.tableData.rows[0][1] === "0.499", "urine rate 3dp, no 0.50 beside OLIGURIA");
const auc = computeAucFromDose({ doseMg: 1, clearanceLh: 1e6 });
assert.ok(auc.ok && auc.tableData.rows[0][1] !== "0.00", "small AUC not display-zeroed");
const tds = computeConTds({ conductivityUsCm: 0.001, tdsFactor: 0.5 });
assert.ok(tds.ok && tds.tableData.rows[0][1] !== "0.00", "small TDS not display-zeroed");
const z = computeZscZ({ value: 40, referenceMean: 100, referenceSd: 15 });
assert.ok(z.ok && z.tableData.rows[1][1] !== "0.0", "z=-4 percentile not 0.0");
const up = computeConUltrapureGate({ resistivityMohmCm: 50, tocPpb: 5 });
assert.ok(up.ok && /^CHECK/.test(up.status), "50 Mohm-cm is implausible, not PASS");
assert.equal(computeTabSupply({ tabletsOnHand: 30.5, fractionsPerDay: 2, fraction: 0.5 }).ok, false, "fractional tablets rejected");
const thaw = computeAliThawGate({ cyclesUsed: 3, maxCycles: 3 });
assert.ok(thaw.ok && /^AT LIMIT/.test(thaw.status), "used==max is AT LIMIT");
const band = computeBanNearest({ calculatedMg: 725.4, bandStepMg: 0.5 });
assert.ok(band.ok && band.tableData.rows[0][1] === "725.5", "fractional banded dose not rounded in display");
console.log("sweep200 display pins ok");
