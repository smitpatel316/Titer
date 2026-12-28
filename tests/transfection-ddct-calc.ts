import assert from "node:assert/strict";
import { computeDdctKnockdown, computePlasmidMasterMix, computeSirnaMasterMix } from "../src/lib/transfection-ddct-calc";
let passed = 0;
const sirna = computeSirnaMasterMix({ finalNm: 25, volumeMlPerWell: 0.5, stockUm: 20, wells: 24, overagePct: 10 });
assert.equal(sirna.ok, true);
if (sirna.ok) {
  assert.ok(Math.abs(sirna.pmolPerWell - 12.5) < 1e-12);
  assert.ok(Math.abs(sirna.stockUlPerWell - 0.625) < 1e-12);
  assert.ok(Math.abs(sirna.totalStockUl - 0.625 * 26.4) < 1e-9);
}
passed++;
const plasmid = computePlasmidMasterMix({ ngPerWell: 500, stockNgPerUl: 250, reagentUlPerUg: 3, wells: 24, overagePct: 10 });
assert.equal(plasmid.ok, true);
if (plasmid.ok) {
  assert.ok(Math.abs(plasmid.stockUlPerWell - 2) < 1e-12);
  assert.ok(Math.abs(plasmid.reagentUlPerWell - 1.5) < 1e-12);
  assert.ok(Math.abs(plasmid.totalDnaUg - 13.2) < 1e-9);
}
passed++;
const dd = computeDdctKnockdown({ ctTargetTreated: 24.5, ctRefTreated: 18.0, ctTargetControl: 22.0, ctRefControl: 18.1 });
assert.equal(dd.ok, true);
if (dd.ok) {
  assert.ok(Math.abs(dd.ddCt - 2.6) < 1e-12);
  assert.ok(Math.abs(dd.foldChange - 2 ** -2.6) < 1e-12);
  assert.ok(dd.knockdownPct > 83 && dd.knockdownPct < 84);
}
const eff = computeDdctKnockdown({ ctTargetTreated: 24.5, ctRefTreated: 18.0, ctTargetControl: 22.0, ctRefControl: 18.1, efficiencyTarget: 1.9, efficiencyRef: 1.95 });
assert.equal(eff.ok, true);
if (eff.ok && dd.ok) assert.ok(eff.foldChange > dd.foldChange); // lower efficiency => less extreme fold
passed++;
assert.equal(computeSirnaMasterMix({ finalNm: 25, volumeMlPerWell: 0.5, stockUm: 0.01, wells: 24 }).ok, false); // too dilute
assert.equal(computeSirnaMasterMix({ finalNm: 25, volumeMlPerWell: 0.5, stockUm: 20, wells: 2.5 }).ok, false);
assert.equal(computeDdctKnockdown({ ctTargetTreated: 60, ctRefTreated: 18, ctTargetControl: 22, ctRefControl: 18 }).ok, false);
assert.equal(computeDdctKnockdown({ ctTargetTreated: 24, ctRefTreated: 18, ctTargetControl: 22, ctRefControl: 18, efficiencyTarget: 2.5 }).ok, false);
passed++;
console.log(`transfection-ddct-calc: ${passed}/4 checks passed`);
