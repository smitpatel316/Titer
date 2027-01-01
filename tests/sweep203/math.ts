// Sweep 203 pins (UNRUN at filing; drain runs): Batch 221 math honesty.
import assert from "node:assert/strict";
import { computeGmeMean, computeGmeValue2 } from "../../src/lib/geometric-mean-check-calc";
import { computeHmeMean, computeHmeValue2 } from "../../src/lib/harmonic-mean-check-calc";
import { computeRmsValue, computeRmsValue2 } from "../../src/lib/root-mean-square-check-calc";
import { computeAsvVolume, computeAsvConc } from "../../src/lib/antibiotic-stock-volume-check-calc";
import { computeDapPmol, computeDapNg } from "../../src/lib/dna-amount-pmol-check-calc";
import { computeCsdCells, computeCsdDensity } from "../../src/lib/cell-seeding-density-check-calc";
import { computePerError, computePerTrue } from "../../src/lib/percent-error-check-calc";
import { computeUorRate } from "../../src/lib/urine-output-rate-check-calc";
import { computeGamPercent } from "../../src/lib/gel-agarose-mass-check-calc";
import { computeShiHr } from "../../src/lib/shock-index-check-calc";
import { computeWcpFinal } from "../../src/lib/weight-change-percent-check-calc";
import { computeBcrBun } from "../../src/lib/bun-creatinine-ratio-check-calc";

// Scale underflow: representable tiny results, not 0 / NaN-rejection.
const gm = computeGmeMean({ value1: 1e-200, value2: 1e-200 });
assert.ok(gm.ok && Math.abs(gm.geometricMean / 1e-200 - 1) < 1e-9);
const gm2 = computeGmeValue2({ geometricMean: 1e-200, value1: 1e-200 });
assert.ok(gm2.ok && Math.abs(gm2.value2 / 1e-200 - 1) < 1e-9);
const hm = computeHmeMean({ value1: 1e-308, value2: 1e-308 });
assert.ok(hm.ok && Math.abs(hm.harmonicMean / 1e-308 - 1) < 1e-9);
const hm2 = computeHmeValue2({ harmonicMean: 1e-308, value1: 1e-308 });
assert.ok(hm2.ok && Math.abs(hm2.value2 / 1e-308 - 1) < 1e-9);
const rms = computeRmsValue({ value1: 1e-200, value2: 0 });
assert.ok(rms.ok && Math.abs(rms.rootMeanSquare / (1e-200 / Math.SQRT2) - 1) < 1e-9);
const rms2 = computeRmsValue2({ rootMeanSquare: 1e-200, value1: 0 });
assert.ok(rms2.ok && Math.abs(rms2.value2 / (Math.SQRT2 * 1e-200) - 1) < 1e-9);
const uor = computeUorRate({ urineVolumeMl: 1e-200, weightKg: 1e-200, hours: 1e-200 });
assert.ok(uor.ok && Math.abs(uor.rateMlKgH / 1e200 - 1) < 1e-9);

// Impossible dilution + zero target.
assert.ok(!computeAsvVolume({ targetUgPerMl: 1000000, finalVolumeMl: 500, stockMgPerMl: 1 }).ok);
assert.ok(!computeAsvConc({ stockVolumeUl: 1000000, stockMgPerMl: 50, finalVolumeMl: 500 }).ok);
const asv0 = computeAsvVolume({ targetUgPerMl: 0, finalVolumeMl: 500, stockMgPerMl: 50 });
assert.ok(asv0.ok && asv0.stockVolumeUl === 0);

// Percent-error inverse round-trips negative true values (sweep202 residual).
const pe = computePerError({ experimentalValue: 95, trueValue: -100 });
assert.ok(pe.ok && pe.percentError === -195);
const pt = computePerTrue({ experimentalValue: 95, percentError: -195 });
assert.ok(pt.ok && Math.abs(pt.trueValue - -100) < 1e-9);
assert.ok(!computePerTrue({ experimentalValue: 95, percentError: -100 }).ok);

// Counts / zero-valid.
assert.ok(!computeDapPmol({ massNg: 100, lengthBp: 1000.5 }).ok);
const dap0 = computeDapPmol({ massNg: 0, lengthBp: 1000 });
assert.ok(dap0.ok && dap0.amountPmol === 0);
const dapNg0 = computeDapNg({ amountPmol: 0, lengthBp: 1000 });
assert.ok(dapNg0.ok && dapNg0.massNg === 0);
const csd = computeCsdCells({ densityCellsPerCm2: 100, areaCm2: 9.615 });
assert.ok(csd.ok && csd.wholeCellsNeeded === 962);
assert.ok(!computeCsdDensity({ cellsSeeded: 100.5, areaCm2: 9.6 }).ok);

// Inverse results outside the forward/physiologic domain.
assert.ok(!computeGamPercent({ agaroseG: 100, volumeMl: 100 }).ok);
assert.ok(!computeShiHr({ shockIndex: 10, systolicBpMmHg: 400 }).ok);
assert.ok(!computeWcpFinal({ initialWeightKg: 80, changePercent: 10000 }).ok);
assert.ok(!computeBcrBun({ ratio: 1000000, creatinineMgDl: 1000 }).ok);
console.log("ok   sweep203 math tests passed");
