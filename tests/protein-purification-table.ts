import assert from "node:assert/strict";
import {
  computeA280Concentration,
  computeLysisYield,
  computePurificationTable,
} from "../src/lib/protein-purification-table";

let passed = 0;

// 1. Exact 4-step purification table fold / yield / specific activity
const t = computePurificationTable(
  [
    "Crude lysate, 100, 10.0, 20.0",
    "Salt cut, 40, 8.0, 40.0",
    "Affinity, 10, 4.0, 120.0",
    "SEC polish, 5, 2.0, 200.0",
  ].join("\n"),
);
assert.equal(t.ok, true);
if (t.ok) {
  assert.equal(t.steps.length, 4);
  assert.ok(Math.abs(t.steps[0].specActUMg - 2.0) < 1e-9);
  assert.ok(Math.abs(t.finalFold - 50.0) < 1e-9);
  assert.ok(Math.abs(t.finalYieldPct - 50.0) < 1e-9);
  assert.equal(t.tableData.rows.length, 4);
}
passed++;

// 2. Exact lysis volume & productivity
const l = computeLysisYield({ pelletMassG: 10, mlPerGram: 5, totalTargetMg: 40, cultureVolL: 2 });
assert.equal(l.ok, true);
if (l.ok) {
  assert.equal(l.bufferVolMl, 50);
  assert.equal(l.totalVolMl, 60);
  assert.equal(l.yieldMgPerG, 4);
  assert.equal(l.yieldMgPerL, 20);
}
passed++;

// 3. Beer-Lambert A280 mg/mL, µM, A260/A280 purity flag + strict rejections
const e = computeA280Concentration({ a280: 1.5, a260: 0.85, dilutionFactor: 2, e01Pct: 1.5, pathCm: 1.0, mwKda: 50 });
assert.equal(e.ok, true);
if (e.ok) {
  assert.ok(Math.abs(e.concMgMl - 2.0) < 1e-9);
  assert.ok(Math.abs(e.concUm - 40.0) < 1e-9);
  assert.equal(e.purityStatus, "Pure protein");
}
assert.equal(computePurificationTable("Only one, 10, 1, 2").ok, false);
assert.equal(computeLysisYield({ pelletMassG: 0, mlPerGram: 5, totalTargetMg: 40, cultureVolL: 2 }).ok, false);
assert.equal(computeA280Concentration({ a280: 0, a260: 0.5, dilutionFactor: 1, e01Pct: 1, pathCm: 1, mwKda: 50 }).ok, false);
passed++;

console.log(`protein-purification-table: ${passed}/3 checks passed`);
