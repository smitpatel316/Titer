// Sweep 202 pins (UNRUN at filing; drain runs): Batch 220 math/domain honesty.
import assert from "node:assert/strict";
import { computeCsnCorrected } from "../../src/lib/corrected-sodium-glucose-check-calc";
import { computeCcaCorrected, computeCcaMeasured } from "../../src/lib/corrected-calcium-check-calc";
import { computePerError, computePerTrue } from "../../src/lib/percent-error-check-calc";
import { computePmvTotal, computePmvReactions } from "../../src/lib/pcr-mastermix-volume-check-calc";
import { computeSemSem, computeSemSd } from "../../src/lib/standard-error-mean-check-calc";
import { computeBlaConc } from "../../src/lib/beer-lambert-absorbance-check-calc";
import { computeRdnRd } from "../../src/lib/risk-difference-nnt-check-calc";

// Glucose below 100 mg/dL: no correction, not an error.
const na = computeCsnCorrected({ measuredSodiumMeqL: 140, glucoseMgDl: 90 });
assert.ok(na.ok && na.correctedSodiumMeqL === 140);
// Negative corrected/implied calcium is not exported as valid.
assert.ok(!computeCcaCorrected({ measuredCalciumMgDl: 0, albuminGDl: 20 }).ok);
assert.ok(!computeCcaMeasured({ correctedCalciumMgDl: 0, albuminGDl: 0 }).ok);
// Negative true values work; inverse cannot fabricate true value 0.
const pe = computePerError({ experimentalValue: -95, trueValue: -100 });
assert.ok(pe.ok && Math.abs(pe.percentError + 5) < 1e-9);
assert.ok(!computePerTrue({ experimentalValue: 0, percentError: 10 }).ok);
// Whole reactions only; fractional reaction counts rejected.
assert.ok(!computePmvTotal({ reactions: 24.5 }).ok);
const pmv = computePmvReactions({ totalVolumeUl: 527, volumePerReactionUl: 20, overagePercent: 10 });
assert.ok(pmv.ok && pmv.wholeReactions === 23 && pmv.reactions > 23.9);
// SEM needs integer n >= 2.
assert.ok(!computeSemSem({ sampleSize: 2.5 }).ok);
assert.ok(!computeSemSd({ sampleSize: 1 }).ok);
// Beer-Lambert concentration survives denominator underflow.
const bla = computeBlaConc({ absorbance: 1e-300, molarAbsorptivity: 1e-200, pathLengthCm: 1e-200 });
assert.ok(bla.ok && Math.abs(bla.concentrationM / 1e100 - 1) < 1e-9);
// NNT overflow is labelled as a bound, not "no finite value".
const nnt = computeRdnRd({ controlPct: 1e-320, treatmentPct: 0 });
assert.ok(nnt.ok && nnt.nnt === null && JSON.stringify(nnt.tableData).includes(">1.79e308"));
console.log("ok   sweep202 math tests passed");
