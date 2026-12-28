import assert from "node:assert/strict";
import {
  computeNucleicAcidPurity,
  computePathlengthNorm,
  computeVierordtMix,
} from "../src/lib/spectro-beer-mix-calc";

let passed = 0;

// 1. Exact 2-component Vierordt deconvolution
const mix = computeVierordtMix({ a1: 0.38, a2: 0.35, eA1: 0.10, eB1: 0.02, eA2: 0.01, eB2: 0.08, pathCm: 1 });
assert.equal(mix.ok, true);
if (mix.ok) {
  assert.ok(Math.abs(mix.concAUm - 3) < 1e-9);
  assert.ok(Math.abs(mix.concBUm - 4) < 1e-9);
  assert.ok(Math.abs(mix.totalConcUm - 7) < 1e-9);
}
passed++;

// 2. Exact nucleic acid purity & concentration
const dna = computeNucleicAcidPurity({ type: "dsDNA", a260: 2.0, a280: 1.08, a230: 0.95, dilution: 1 });
assert.equal(dna.ok, true);
if (dna.ok) {
  assert.ok(Math.abs(dna.concNgUl - 100) < 1e-9);
  assert.equal(dna.status, "Pure");
}
passed++;

// 3. Pathlength normalization + strict rejections
const pn = computePathlengthNorm({ aMeasured: 0.25, measuredPathCm: 0.1, targetPathCm: 1.0, targetAu: 0.5 });
assert.equal(pn.ok, true);
if (pn.ok) {
  assert.ok(Math.abs(pn.aNormalized - 2.5) < 1e-9);
  assert.ok(Math.abs(pn.recDilutionFactor - 5.0) < 1e-9);
}
assert.equal(computeVierordtMix({ a1: 1, a2: 2, eA1: 2, eB1: 4, eA2: 1, eB2: 2 }).ok, false);
assert.equal(computeNucleicAcidPurity({ type: "bad" as never, a260: 1, a280: 0.5, a230: 0.5 }).ok, false);
assert.equal(computePathlengthNorm({ aMeasured: 0, measuredPathCm: 1 }).ok, false);
passed++;

console.log(`spectro-beer-mix-calc: ${passed}/3 checks passed`);
