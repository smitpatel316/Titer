import assert from "node:assert/strict";
import {
  computeDdpcrCnv,
  computeDdpcrConcentration,
  computeRareMutationFa,
} from "../src/lib/ddpcr-poisson-calc";

// Check 1: Poisson exact cpd = -ln(1 - p) & saturation warning
const abs = computeDdpcrConcentration({
  positiveDroplets: 4000,
  totalDroplets: 20000,
  dropletVolNl: 0.85,
  dilutionFactor: 1,
});
assert.equal(abs.ok, true);
const expectedCpd = -Math.log(0.8);
assert.ok(Math.abs(abs.cpd - expectedCpd) < 1e-9);
assert.ok(Math.abs(abs.copiesPerUl - expectedCpd / 0.00085) < 1e-6);
assert.equal(abs.saturationWarning, false);

const sat = computeDdpcrConcentration({
  positiveDroplets: 19500,
  totalDroplets: 20000,
});
assert.equal(sat.ok, true);
assert.equal(sat.saturationWarning, true);

// Check 2: CNV exact
const cnv = computeDdpcrCnv({ targetCopiesUl: 300, refCopiesUl: 200, refPloidy: 2 });
assert.equal(cnv.ok, true);
assert.ok(Math.abs(cnv.cnv - 3) < 1e-9);

// Check 3: Rare mutation FA% exact & guards
const fa = computeRareMutationFa({ mutantCopiesUl: 15, wtCopiesUl: 985 });
assert.equal(fa.ok, true);
assert.ok(Math.abs(fa.fractionalAbundancePct - 1.5) < 1e-9);

assert.equal(
  computeDdpcrConcentration({ positiveDroplets: 20000, totalDroplets: 20000 }).ok,
  false,
);
assert.equal(computeDdpcrConcentration({ positiveDroplets: 5, totalDroplets: 50 }).ok, false);

console.log("ddpcr-poisson-calc: 3/3 checks passed");
