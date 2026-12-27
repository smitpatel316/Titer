import assert from "node:assert/strict";
import {
  computeFourLipidMix,
  computeMicrofluidicMixing,
  computeNpRatio,
} from "../src/lib/lipid-nanoparticle-formulation";

// Check 1: N/P stoichiometry exact
const np = computeNpRatio({ rnaMassUg: 99, rnaNtMw: 330, npRatio: 6, ionizableMw: 710 });
assert.equal(np.ok, true);
assert.ok(Math.abs(np.phosphateNmol - 300) < 1e-9);
assert.ok(Math.abs(np.ionizableNmol - 1800) < 1e-9);
assert.ok(Math.abs(np.ionizableMassUg - 1278) < 1e-9);

// Check 2: 4-lipid stock recipe & sum!=100% rejection
const mix = computeFourLipidMix({
  ionizableNmol: 1800,
  molPctIonizable: 50,
  molPctHelper: 10,
  molPctChol: 38.5,
  molPctPeg: 1.5,
  stockConcMm: 10,
});
assert.equal(mix.ok, true);
assert.ok(Math.abs(mix.totalLipidNmol - 3600) < 1e-9);
assert.ok(Math.abs(mix.totalStockVolUl - 360) < 1e-9);
assert.equal(
  computeFourLipidMix({
    ionizableNmol: 1800,
    molPctIonizable: 50,
    molPctHelper: 10,
    molPctChol: 30,
    molPctPeg: 1.5,
    stockConcMm: 10,
  }).ok,
  false,
);

// Check 3: Microfluidic FRR 3:1 volumes & run time exact + validation guards
const mf = computeMicrofluidicMixing({ totalVolMl: 4, frrAqueousToOrganic: 3, tfrMlMin: 12 });
assert.equal(mf.ok, true);
assert.ok(Math.abs(mf.aqueousVolMl - 3) < 1e-9);
assert.ok(Math.abs(mf.organicVolMl - 1) < 1e-9);
assert.ok(Math.abs(mf.runTimeSec - 20) < 1e-9);

assert.equal(computeNpRatio({ rnaMassUg: 0, npRatio: 6, ionizableMw: 710 }).ok, false);
assert.equal(
  computeMicrofluidicMixing({ totalVolMl: 4, frrAqueousToOrganic: 0, tfrMlMin: 12 }).ok,
  false,
);

console.log("lipid-nanoparticle-formulation: 3/3 checks passed");
