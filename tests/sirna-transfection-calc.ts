import assert from "node:assert/strict";
import {
  computeKnockdownDdCt,
  computePlasmidMix,
  computeSirnaMix,
} from "../src/lib/sirna-transfection-calc";

let passed = 0;

// 1. Exact siRNA pmol & master mix overage
const s = computeSirnaMix({
  targetNm: 20,
  wellVolUl: 500,
  stockUm: 10,
  reagentPerWellUl: 1.5,
  nWells: 10,
  overagePct: 10,
});
assert.equal(s.ok, true);
if (s.ok) {
  assert.ok(Math.abs(s.pmolPerWell - 10) < 1e-9);
  assert.ok(Math.abs(s.stockUlPerWell - 1) < 1e-9);
  assert.ok(Math.abs(s.totalStockUl - 11) < 1e-9);
  assert.ok(Math.abs(s.totalReagentUl - 16.5) < 1e-9);
}
passed++;

// 2. Exact plasmid DNA & reagent volumes
const p = computePlasmidMix({
  dnaNgPerWell: 500,
  stockNgUl: 250,
  ratioUlPerUg: 3,
  nWells: 10,
  overagePct: 10,
});
assert.equal(p.ok, true);
if (p.ok) {
  assert.ok(Math.abs(p.dnaUlPerWell - 2) < 1e-9);
  assert.ok(Math.abs(p.reagentUlPerWell - 1.5) < 1e-9);
  assert.ok(Math.abs(p.totalDnaUl - 22) < 1e-9);
  assert.ok(Math.abs(p.totalReagentUl - 16.5) < 1e-9);
}
passed++;

// 3. Exact ddCt relative expression & knockdown % + strict rejections
const kd = computeKnockdownDdCt({ ctTargetTreated: 24, ctRefTreated: 18, ctTargetCtrl: 22, ctRefCtrl: 18 });
assert.equal(kd.ok, true);
if (kd.ok) {
  assert.ok(Math.abs(kd.ddCt - 2) < 1e-9);
  assert.ok(Math.abs(kd.relExpr - 0.25) < 1e-9);
  assert.ok(Math.abs(kd.knockdownPct - 75.0) < 1e-9);
}
assert.equal(computeSirnaMix({ targetNm: 0, wellVolUl: 500, stockUm: 10, reagentPerWellUl: 1.5, nWells: 10, overagePct: 10 }).ok, false);
assert.equal(computePlasmidMix({ dnaNgPerWell: 500, stockNgUl: 250, ratioUlPerUg: 3, nWells: 1.5, overagePct: 10 }).ok, false);
assert.equal(computeKnockdownDdCt({ ctTargetTreated: -1, ctRefTreated: 18, ctTargetCtrl: 22, ctRefCtrl: 18 }).ok, false);
passed++;

console.log(`sirna-transfection-calc: ${passed}/3 checks passed`);
