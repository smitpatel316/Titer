import assert from "node:assert/strict";
import { computeChiaPetAnchorQc, computeChiaPetMix, computeChiaPetPetQc } from "../src/lib/chia-pet-loop-qc-calc";

const m = computeChiaPetMix({ sampleCount: 2, cellsPerRxnMillions: 20, bridgeLinkerPmolPerRxn: 200, antibodyUgPerRxn: 20, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalLinkerPmol - 440) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const p = computeChiaPetPetQc({ linkerValidPets: 30000000, selfLigationPets: 12000000, intraLongPetsGt8kb: 9000000, interChromPets: 3000000 });
assert.equal(p.ok, true);
if (p.ok) {
  assert.ok(Math.abs(p.intraLongPct - 30) < 1e-12);
  assert.ok(Math.abs(p.intraToInterRatio - 3) < 1e-12);
}

const a = computeChiaPetAnchorQc({ anchorFripPct: 26, pcrDupPct: 19, pet2PlusClusters: 8500 });
assert.equal(a.ok, true);
if (a.ok) assert.ok(a.verdict.startsWith("PASS"));

assert.equal(computeChiaPetPetQc({ linkerValidPets: 100, selfLigationPets: 80, intraLongPetsGt8kb: 30, interChromPets: 10 }).ok, false);
console.log("ok   chia-pet-loop-qc-calc tests passed");
