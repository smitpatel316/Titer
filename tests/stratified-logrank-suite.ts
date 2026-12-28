import assert from "node:assert/strict";
import { computeStratifiedLogRank, type StratifiedSurvivalRow } from "../src/stats/survival/stratified-logrank-suite";

let passed = 0;

// 1. Strongly separated 2-stratum survival dataset yields HR > 1.5, p < 0.05, exact O-E and V sums
const sep: StratifiedSurvivalRow[] = [
  { time: 10, event: 1, group: 0, stratum: "A" },
  { time: 12, event: 1, group: 0, stratum: "A" },
  { time: 14, event: 1, group: 0, stratum: "A" },
  { time: 18, event: 0, group: 0, stratum: "A" },
  { time: 3, event: 1, group: 1, stratum: "A" },
  { time: 4, event: 1, group: 1, stratum: "A" },
  { time: 6, event: 1, group: 1, stratum: "A" },
  { time: 8, event: 1, group: 1, stratum: "A" },
  { time: 15, event: 1, group: 0, stratum: "B" },
  { time: 18, event: 1, group: 0, stratum: "B" },
  { time: 20, event: 0, group: 0, stratum: "B" },
  { time: 22, event: 0, group: 0, stratum: "B" },
  { time: 5, event: 1, group: 1, stratum: "B" },
  { time: 7, event: 1, group: 1, stratum: "B" },
  { time: 9, event: 1, group: 1, stratum: "B" },
  { time: 11, event: 1, group: 1, stratum: "B" },
];
const rSep = computeStratifiedLogRank(sep);
assert.equal(rSep.ok, true);
if (rSep.ok) {
  assert.ok(rSep.hazardRatio > 1.5);
  assert.ok(rSep.pValue < 0.05);
  const sumOE = rSep.strata.reduce((s, x) => s + x.obsMinusExp1, 0);
  const sumV = rSep.strata.reduce((s, x) => s + x.variance, 0);
  assert.ok(Math.abs(rSep.obsMinusExp1 - sumOE) < 1e-12);
  assert.ok(Math.abs(rSep.totalVariance - sumV) < 1e-12);
}
passed++;

// 2. Null identical survival yields chiSq=0, p=1, valid TableData
const nullRows: StratifiedSurvivalRow[] = [
  { time: 5, event: 1, group: 0, stratum: "A" },
  { time: 10, event: 1, group: 0, stratum: "A" },
  { time: 5, event: 1, group: 1, stratum: "A" },
  { time: 10, event: 1, group: 1, stratum: "A" },
  { time: 8, event: 1, group: 0, stratum: "B" },
  { time: 14, event: 1, group: 0, stratum: "B" },
  { time: 8, event: 1, group: 1, stratum: "B" },
  { time: 14, event: 1, group: 1, stratum: "B" },
];
const rNull = computeStratifiedLogRank(nullRows);
assert.equal(rNull.ok, true);
if (rNull.ok) {
  assert.ok(rNull.chiSq < 1e-12);
  assert.ok(rNull.pValue > 0.5);
  assert.deepEqual(rNull.tableData.columns, ["Stratum / Overall", "n", "Events", "O₁ − E₁", "Variance"]);
}
passed++;

// 3. Rejects <2 strata, single-group stratum, zero events, negative time
assert.equal(computeStratifiedLogRank(sep.filter((r) => r.stratum === "A")).ok, false);
assert.equal(
  computeStratifiedLogRank([
    { time: 5, event: 1, group: 0, stratum: "A" },
    { time: 6, event: 1, group: 0, stratum: "A" },
    { time: 7, event: 1, group: 0, stratum: "A" },
    { time: 5, event: 1, group: 0, stratum: "B" },
    { time: 6, event: 1, group: 1, stratum: "B" },
    { time: 7, event: 1, group: 1, stratum: "B" },
  ]).ok,
  false,
);
assert.equal(computeStratifiedLogRank(nullRows.map((r) => ({ ...r, event: 0 as const }))).ok, false);
assert.equal(computeStratifiedLogRank([{ ...nullRows[0], time: -1 }, ...nullRows.slice(1)]).ok, false);
passed++;

console.log(`stratified-logrank-suite: ${passed}/3 checks passed`);
