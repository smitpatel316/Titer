// Sweep 206 pins (UNRUN at filing; drain runs): bounded viability percent
// below 100 must not display as 100; whole counts display exactly.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeCvpPercent, computeCvpTotal } from "../../src/lib/cell-viability-percent-check-calc";
import { computeDftDegrees, computeDftSecond } from "../../src/lib/degrees-freedom-two-sample-check-calc";
import { computeStgTotal, computeStgPerGroup } from "../../src/lib/sample-total-groups-check-calc";
import { computeSepInBed } from "../../src/lib/sleep-efficiency-percent-check-calc";

const cvp = computeCvpPercent({ viableCells: 9999999, totalCells: 10000000 });
assert.ok(cvp.ok && cvp.percent < 100 && Number(cvp.tableData.rows[0][1]) < 100);
const total = computeCvpTotal({ viableCells: 1234567, percent: 100 });
assert.ok(total.ok && total.tableData.rows[0][1] === "1234567");
const df = computeDftDegrees({ firstSampleSize: 1234567, secondSampleSize: 2 });
assert.ok(df.ok && df.tableData.rows[0][1] === "1234567");
const second = computeDftSecond({ degreesOfFreedom: 1234569, firstSampleSize: 2 });
assert.ok(second.ok && second.tableData.rows[0][1] === "1234569");
const stg = computeStgTotal({ groupCount: 12345, perGroupCount: 10000 });
assert.ok(stg.ok && stg.tableData.rows[0][1] === "123450000");
const per = computeStgPerGroup({ totalCount: 99999900, groupCount: 100 });
assert.ok(per.ok && per.tableData.rows[0][1] === "999999");
const sep = computeSepInBed({ minutesAsleep: 420, percent: 87.5 });
assert.ok(sep.ok && sep.tableData.rows[0][1] === "480");
for (const [file, needle] of [
  ["cell-viability-percent-check-dialog.tsx", "r0.percent.toPrecision(15)"],
  ["cell-viability-percent-check-dialog.tsx", "String(r1.totalCells)"],
  ["degrees-freedom-two-sample-check-dialog.tsx", "String(r0.degreesOfFreedom)"],
  ["degrees-freedom-two-sample-check-dialog.tsx", "String(r1.secondSampleSize)"],
  ["sample-total-groups-check-dialog.tsx", "String(r0.totalCount)"],
  ["sample-total-groups-check-dialog.tsx", "String(r1.perGroupCount)"],
  ["sleep-efficiency-percent-check-dialog.tsx", "String(r1.minutesInBed)"],
] as const)
  assert.ok(readFileSync(`src/components/${file}`, "utf8").includes(needle), `${file} display precision`);
console.log("ok   sweep206 display tests passed");
