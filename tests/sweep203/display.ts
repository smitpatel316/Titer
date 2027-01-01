// Sweep 203 pins (UNRUN at filing; drain runs): Batch 221 display honesty.
// Small nonzero results must not display as 0.00 in tables/dialogs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeGmeMean } from "../../src/lib/geometric-mean-check-calc";
import { computeCodR2 } from "../../src/lib/coefficient-determination-check-calc";
import { computeRcpOcc } from "../../src/lib/receptor-occupancy-check-calc";
import { computeUorRate } from "../../src/lib/urine-output-rate-check-calc";

const gm = computeGmeMean({ value1: 1e-9, value2: 1e-9 });
assert.ok(gm.ok && Number(gm.tableData.rows[0][1]) > 0);
const cod = computeCodR2({ correlationR: 0.001 });
assert.ok(cod.ok && Number(cod.tableData.rows[0][1]) > 0);
const rcp = computeRcpOcc({ ligandConcentration: 1, kd: 1000000 });
assert.ok(rcp.ok && Number(rcp.tableData.rows[0][1]) > 0);
const uor = computeUorRate({ urineVolumeMl: 1, weightKg: 1000, hours: 10000 });
assert.ok(uor.ok && Number(uor.tableData.rows[0][1]) > 0);
// No Batch 221 calc/dialog still formats results with toFixed.
for (const n of ["antibiotic-stock-volume","bun-creatinine-ratio","cell-seeding-density","coefficient-determination","dna-amount-pmol","free-drug-concentration","gel-agarose-mass","geometric-mean","harmonic-mean","percent-inhibition","receptor-occupancy","root-mean-square","shock-index","steady-state-concentration","urine-output-rate","weight-change-percent"]) {
  assert.ok(!readFileSync(`src/lib/${n}-check-calc.ts`, "utf8").includes(".toFixed("), n);
  assert.ok(!readFileSync(`src/components/${n}-check-dialog.tsx`, "utf8").includes(".toFixed("), n);
}
console.log("ok   sweep203 display tests passed");
