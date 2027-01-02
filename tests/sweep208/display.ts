// Sweep 208 pins (UNRUN at filing; drain runs): exact integer results
// above six significant figures display exactly in Batch 226 tables
// (1234567, never the 6-sig-fig rounding "1234570"); dialogs mirror
// the same rule. Non-integers keep 6 sig figs.
import assert from "node:assert/strict";
import { computeAmsMass } from "../../src/lib/antibody-mass-per-sample-check-calc";
import { computeCdtTotal } from "../../src/lib/calorie-deficit-total-check-calc";
import { computeCpkTotal } from "../../src/lib/clearance-per-kg-check-calc";
import { computeCiwWidth, computeCiwUpper } from "../../src/lib/confidence-interval-width-check-calc";
import { computeCfcTotal } from "../../src/lib/culture-flask-count-check-calc";
import { computeDmlMass } from "../../src/lib/dna-mass-per-lane-check-calc";
import { computeEurUnits } from "../../src/lib/enzyme-units-per-reaction-check-calc";
import { computeEstTotal } from "../../src/lib/exercise-session-total-duration-check-calc";
import { computeEpdAuc } from "../../src/lib/exposure-per-dose-check-calc";
import { computeIbcTotal } from "../../src/lib/infusion-bag-count-check-calc";
import { computeMftMean, computeMftTotal } from "../../src/lib/mean-from-total-check-calc";
import { computeRvcResidual, computeRvcObserved } from "../../src/lib/residual-value-check-calc";
import { computeSrrSlope, computeSrrRise } from "../../src/lib/slope-rise-run-check-calc";

type R = { ok: boolean; tableData?: { rows: unknown[][] } };
const exact = (r: R, label: string) =>
  assert.ok(r.ok && r.tableData?.rows[0][1] === "1234567", `${label}: ${JSON.stringify(r.tableData?.rows[0])}`);
exact(computeAmsMass({ antibodyConcentrationUgPerMl: 123456.7, sampleVolumeMl: 10 }), "antibody mass");
exact(computeCdtTotal({ dailyDeficitKcal: 12345.67, dayCount: 100 }), "total deficit");
exact(computeCpkTotal({ clearanceMlPerMinPerKg: 123456.7, bodyWeightKg: 10 }), "total clearance");
exact(computeCiwWidth({ upperBound: 1234567, lowerBound: 0 }), "interval width");
exact(computeCiwUpper({ lowerBound: 1234567, intervalWidth: 0 }), "upper bound");
exact(computeCfcTotal({ flaskCount: 1234567, mediaPerFlaskMl: 1 }), "total media");
exact(computeDmlMass({ dnaConcentrationNgPerUl: 123456.7, loadingVolumeUl: 10 }), "DNA mass");
exact(computeEurUnits({ enzymeActivityUnitsPerUl: 123456.7, enzymeVolumeUl: 10 }), "enzyme units");
exact(computeEstTotal({ sessionCount: 1234567, minutesPerSession: 1 }), "total duration");
exact(computeEpdAuc({ exposurePerDoseHourPerL: 123456.7, doseMg: 10 }), "AUC");
exact(computeIbcTotal({ bagCount: 1234567, volumePerBagMl: 1 }), "total infusion");
exact(computeMftMean({ totalValue: 1234567, sampleCount: 1 }), "mean");
exact(computeMftTotal({ meanValue: 1234567, sampleCount: 1 }), "total value");
exact(computeRvcResidual({ observedValue: 1234567, predictedValue: 0 }), "residual");
exact(computeRvcObserved({ predictedValue: 1234567, residualValue: 0 }), "observed");
exact(computeSrrSlope({ riseValue: 1234567, runValue: 1 }), "slope");
exact(computeSrrRise({ slopeValue: 1234567, runValue: 1 }), "rise");
// Non-integer display unchanged (6 sig figs).
const third = computeSrrSlope({ riseValue: 1, runValue: 3 });
assert.ok(third.ok && third.tableData.rows[0][1] === "0.333333", "non-integer keeps 6 sig figs");
console.log("ok   sweep208 display tests passed");
