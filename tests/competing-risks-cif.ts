import assert from "node:assert/strict";
import { computeCompetingRisksCif, parseCompetingRisksText } from "../src/stats/survival/competing-risks-cif";

const rows = [
  { time: 3, status: 1 as const, group: 0 as const },
  { time: 5, status: 1 as const, group: 0 as const },
  { time: 7, status: 2 as const, group: 0 as const },
  { time: 8, status: 1 as const, group: 0 as const },
  { time: 10, status: 0 as const, group: 0 as const },
  { time: 12, status: 1 as const, group: 0 as const },
  { time: 14, status: 2 as const, group: 0 as const },
  { time: 16, status: 0 as const, group: 0 as const },
  { time: 4, status: 2 as const, group: 1 as const },
  { time: 6, status: 2 as const, group: 1 as const },
  { time: 9, status: 1 as const, group: 1 as const },
  { time: 11, status: 2 as const, group: 1 as const },
  { time: 13, status: 0 as const, group: 1 as const },
  { time: 15, status: 1 as const, group: 1 as const },
  { time: 17, status: 0 as const, group: 1 as const },
  { time: 19, status: 0 as const, group: 1 as const },
];

// 1. Aalen-Johansen CIF <= naive 1-KM and sums <= 1
const res = computeCompetingRisksCif({ rows, horizon: 15 });
assert.equal(res.ok, true);
assert.ok(res.cif1Group0 > res.cif1Group1);
assert.ok(res.cif1Group0 <= res.naiveKm1Group0 + 1e-12);
assert.ok(res.cif1Group1 <= res.naiveKm1Group1 + 1e-12);
assert.ok(res.cif1Group0 + res.cif2Group0 <= 1 + 1e-12);
assert.ok(res.cif1Group1 + res.cif2Group1 <= 1 + 1e-12);
assert.ok(res.chiSq > 0 && res.pValue >= 0 && res.pValue <= 1);
assert.equal(res.tableData.columns.length, 3);

// 2. Guards
assert.equal(computeCompetingRisksCif({ rows: rows.slice(0, 4), horizon: 15 }).ok, false);
assert.equal(computeCompetingRisksCif({ rows, horizon: 0 }).ok, false);
assert.equal(computeCompetingRisksCif({ rows: rows.map((r) => ({ ...r, group: 0 })), horizon: 15 }).ok, false);
assert.equal(computeCompetingRisksCif({ rows: rows.map((r) => ({ ...r, status: 2 })), horizon: 15 }).ok, false);

// 3. Parser
assert.equal(parseCompetingRisksText("time, status, group\n3, 1, 0").ok, true);
assert.equal(parseCompetingRisksText("NaN, 1, 0").ok, false);
assert.equal(parseCompetingRisksText("3, 3, 0").ok, false);

console.log("competing-risks-cif: 3/3 checks passed");
