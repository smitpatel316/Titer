// Sweep 205 pins (UNRUN at filing; drain runs): bounded percent/proportion
// below its cap must not display as exactly 100 / 1 (table + dialog), and
// a whole total count displays exactly.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computePrcPercent } from "../../src/lib/percent-remaining-check-calc";
import { computePpcPercent } from "../../src/lib/proportion-percent-check-calc";
import { computePcgPercent } from "../../src/lib/protein-calorie-grams-check-calc";
import { computeEcpProportion } from "../../src/lib/expected-count-proportion-check-calc";

const prc = computePrcPercent({ remainingAmount: 9999999, initialAmount: 10000000 });
assert.ok(prc.ok && prc.percentRemaining < 100 && Number(prc.tableData.rows[0][1]) < 100);
const ppc = computePpcPercent({ successes: 9999999, totalCount: 10000000 });
assert.ok(ppc.ok && ppc.percent < 100 && Number(ppc.tableData.rows[0][1]) < 100);
const pcg = computePcgPercent({ proteinGrams: 9999.999, totalCaloriesKcal: 40000 });
assert.ok(pcg.ok && pcg.proteinPercent < 100 && Number(pcg.tableData.rows[0][1]) < 100);
const ecp = computeEcpProportion({ expectedCount: 9999999, totalCount: 10000000 });
assert.ok(ecp.ok && ecp.proportion < 1 && Number(ecp.tableData.rows[0][1]) < 1);
for (const [file, needle] of [
  ["percent-remaining-check-dialog.tsx", "r0.percentRemaining.toPrecision(15)"],
  ["proportion-percent-check-dialog.tsx", "r0.percent.toPrecision(15)"],
  ["protein-calorie-grams-check-dialog.tsx", "r1.proteinPercent.toPrecision(15)"],
  ["expected-count-proportion-check-dialog.tsx", "r1.proportion.toPrecision(15)"],
  ["proportion-percent-check-dialog.tsx", "String(r1.totalCount)"],
] as const)
  assert.ok(readFileSync(`src/components/${file}`, "utf8").includes(needle), `${file} display precision`);
console.log("ok   sweep205 display tests passed");
