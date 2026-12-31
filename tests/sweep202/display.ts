// Sweep 202 pins (UNRUN at filing; drain runs): Batch 220 display honesty.
// Small nonzero results must not display as 0.0000 in tables/dialogs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeBlaAbs } from "../../src/lib/beer-lambert-absorbance-check-calc";
import { computeExrRatio } from "../../src/lib/extraction-ratio-check-calc";
import { computeSemSem } from "../../src/lib/standard-error-mean-check-calc";
import { computeThiIndex } from "../../src/lib/therapeutic-index-check-calc";

const bla = computeBlaAbs({ molarAbsorptivity: 1, concentrationM: 1e-6, pathLengthCm: 1 });
assert.ok(bla.ok && bla.tableData.rows[0][1] !== "0.0000" && Number(bla.tableData.rows[0][1]) > 0);
const exr = computeExrRatio({ inletConcentration: 1000000, outletConcentration: 999999 });
assert.ok(exr.ok && Number(exr.tableData.rows[0][1]) > 0);
const sem = computeSemSem({ standardDeviation: 1e-6, sampleSize: 25 });
assert.ok(sem.ok && Number(sem.tableData.rows[0][1]) > 0);
const thi = computeThiIndex({ td50: 1, ed50: 1000000 });
assert.ok(thi.ok && Number(thi.tableData.rows[0][1]) > 0);
// No Batch 220 calc/dialog still formats results with toFixed.
for (const n of ["beer-lambert-absorbance","cardiac-output-stroke-volume","centrifuge-rcf-rpm","corrected-calcium","corrected-sodium-glucose","dose-per-kg","extraction-ratio","infusion-rate-mlhr","linear-interpolation","pcr-mastermix-volume","percent-error","standard-error-mean","target-heart-rate","therapeutic-index","titration-molarity","weighted-mean"]) {
  assert.ok(!readFileSync(`src/lib/${n}-check-calc.ts`, "utf8").includes(".toFixed("), n);
  assert.ok(!readFileSync(`src/components/${n}-check-dialog.tsx`, "utf8").includes(".toFixed("), n);
}
console.log("ok   sweep202 display tests passed");
