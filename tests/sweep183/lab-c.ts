// Sweep 183 lane C pins (UNRUN by lane author; code-reading only).
import assert from "node:assert/strict";
import { computeDdctKnockdown, computePlasmidMasterMix, computeSirnaMasterMix } from "../../src/lib/transfection-ddct-calc";
import { computeHendersonHasselbalch, computeIonicStrength, computeTrisTemperature, parseIonText } from "../../src/lib/buffer-ionic-strength-calc";

// Malformed first ion row with a numeric token is an error, not a header;
// a genuine all-text header still parses.
assert.equal(parseIonText("Na+, 150, one\nCl-, 150, -1").ok, false);
assert.equal(parseIonText("name, mM, z\nNa+, 150, 1\nCl-, 150, -1").ok, true);
assert.equal(parseIonText("Na+, 150, 1\nCl-, 150, -1").ok, true);

// Small fold change / ratio survive table formatting (not "0.0000").
const strong = computeDdctKnockdown({ ctTargetTreated: 37, ctRefTreated: 18, ctTargetControl: 22, ctRefControl: 18 });
assert.equal(strong.ok, true);
if (strong.ok) {
  const row = strong.tableData.rows.find((r) => String(r[0]).startsWith("Fold change"));
  assert.ok(row && String(row[1]) !== "0.0000" && Number(row[1]) > 0);
}
const hh = computeHendersonHasselbalch({ pKa: 7.2, pH: 2.2, totalMm: 50 });
assert.equal(hh.ok, true);
if (hh.ok) assert.ok(String(hh.tableData.rows[0][1]) !== "0.0000" && Number(hh.tableData.rows[0][1]) > 0);

// siRNA stock filling the whole well leaves no room for medium/reagent;
// diluent row = total - stock; underflow refused.
assert.equal(computeSirnaMasterMix({ finalNm: 20000, volumeMlPerWell: 0.5, stockUm: 20, wells: 24 }).ok, false);
const sirna = computeSirnaMasterMix({ finalNm: 25, volumeMlPerWell: 0.5, stockUm: 20, wells: 24, overagePct: 10 });
assert.equal(sirna.ok, true);
if (sirna.ok) {
  const dil = sirna.tableData.rows.find((r) => String(r[0]).startsWith("Medium/reagent"));
  assert.ok(dil && Math.abs(Number(dil[1]) - (sirna.totalVolumeMl - sirna.totalStockUl / 1000)) < 1e-3);
}
assert.equal(computeSirnaMasterMix({ finalNm: 1e-200, volumeMlPerWell: 1e-200, stockUm: 20, wells: 24 }).ok, false);
assert.equal(computePlasmidMasterMix({ ngPerWell: 1e-300, stockNgPerUl: 1e300, reagentUlPerUg: 3, wells: 24 }).ok, false);

// Non-electroneutral ion set is flagged in the table; balanced set is not.
const lone = computeIonicStrength([{ name: "Na+", concMm: 150, charge: 1 }], 25);
assert.equal(lone.ok, true);
if (lone.ok) assert.ok(lone.tableData.rows.some((r) => String(r[0]).startsWith("Net charge")));
const balanced = computeIonicStrength([{ name: "Na+", concMm: 150, charge: 1 }, { name: "Cl-", concMm: 150, charge: -1 }], 25);
assert.equal(balanced.ok, true);
if (balanced.ok) assert.ok(!balanced.tableData.rows.some((r) => String(r[0]).startsWith("Net charge")));
// Null ion entry errors instead of throwing; species cap enforced.
assert.equal(computeIonicStrength([null as never], 25).ok, false);
assert.equal(computeIonicStrength(Array.from({ length: 10001 }, () => ({ name: "Na+", concMm: 1, charge: 1 })), 25).ok, false);

// Tris extrapolation outside pH 0-14 refused; normal shift intact.
assert.equal(computeTrisTemperature({ pHSet: 14, tempSetC: 100, tempUseC: -10 }).ok, false);
const tris = computeTrisTemperature({ pHSet: 8.0, tempSetC: 25, tempUseC: 4 });
assert.equal(tris.ok, true);
if (tris.ok) assert.ok(Math.abs(tris.pHAtTemp - 8.588) < 1e-9);

console.log("sweep183 lab-c pins: all assertions passed");
