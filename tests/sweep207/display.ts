// Sweep 207 pins (UNRUN at filing; drain runs): whole counts display
// exactly, not rounded to 6 significant figures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeAlqCount } from "../../src/lib/aliquot-count-check-calc";
import { computePrkCountBelow, computePrkPercent } from "../../src/lib/percentile-rank-percent-check-calc";

const alq = computeAlqCount({ totalVolumeUl: 1234567, aliquotVolumeUl: 1 });
assert.ok(alq.ok && alq.tableData.rows[0][1] === "1234567", "aliquot count exact, not 1234570");
const prk = computePrkCountBelow({ percentileRankPercent: 12.3456789, totalCount: 1000000000 });
assert.ok(prk.ok && prk.tableData.rows[0][1] === "123456789", "count below exact, not 123457000");
for (const [file, needle] of [
  ["aliquot-count-check-dialog.tsx", "String(r0.aliquotCount)"],
  ["percentile-rank-percent-check-dialog.tsx", "String(r1.countBelow)"],
] as const)
  assert.ok(readFileSync(`src/components/${file}`, "utf8").includes(needle), `${file} exact whole count`);
// Displayed percent round-trips: feeding the table string back into
// count-below recovers the exact count (CR #1049).
const pct = computePrkPercent({ countBelow: 86932389, totalCount: 587659745 });
assert.ok(pct.ok);
const back = computePrkCountBelow({ percentileRankPercent: Number(pct.tableData.rows[0][1]), totalCount: 587659745 });
assert.ok(back.ok && back.countBelow === 86932389, "displayed percent re-enters to same count");
console.log("ok   sweep207 display tests passed");
