import assert from "node:assert/strict";
import {
  computeConjugationReaction,
  computeHicWeightedDar,
  computeUvVisDar,
} from "../src/lib/adc-dar-calculator";

// Check 1: UV-Vis 2x2 inverse recovers exact DAR = 4.0
const uv = computeUvVisDar({
  a280: 2.66,
  aDrug: 1.44,
  epsMab280: 210_000,
  epsMabDrug: 0,
  epsDrug280: 14_000,
  epsDrugDrug: 36_000,
});
assert.equal(uv.ok, true);
assert.ok(Math.abs(uv.dar - 4) < 1e-9, `DAR=${uv.dar}`);
assert.ok(Math.abs(uv.cMabM * 1e6 - 10) < 1e-9);

// Check 2: HIC weighted average DAR & DAR0 %
const hic = computeHicWeightedDar([
  { darState: 0, areaPct: 5 },
  { darState: 2, areaPct: 20 },
  { darState: 4, areaPct: 50 },
  { darState: 6, areaPct: 20 },
  { darState: 8, areaPct: 5 },
]);
assert.equal(hic.ok, true);
assert.ok(Math.abs(hic.avgDar - 4) < 1e-9);
assert.ok(Math.abs(hic.unconjugatedPct - 5) < 1e-9);
assert.ok(Math.abs(hic.highDarPct - 25) < 1e-9);

// Check 3: Conjugation stoichiometry & DMSO > 10% warning + guards
const conj = computeConjugationReaction({
  mabMassMg: 15,
  mabMwKda: 150,
  payloadEquiv: 6,
  payloadStockMm: 10,
  reactionVolMl: 1,
});
assert.equal(conj.ok, true);
assert.ok(Math.abs(conj.mabNmol - 100) < 1e-9);
assert.ok(Math.abs(conj.payloadVolUl - 60) < 1e-9);
assert.equal(conj.dmsoWarning, false);

const conjHigh = computeConjugationReaction({
  mabMassMg: 15,
  mabMwKda: 150,
  payloadEquiv: 12,
  payloadStockMm: 10,
  reactionVolMl: 1,
});
assert.equal(conjHigh.ok, true);
assert.equal(conjHigh.dmsoWarning, true);

assert.equal(
  computeUvVisDar({
    a280: 1,
    aDrug: 1,
    epsMab280: 100,
    epsMabDrug: 100,
    epsDrug280: 100,
    epsDrugDrug: 100,
  }).ok,
  false,
);

console.log("adc-dar-calculator: 3/3 checks passed");
