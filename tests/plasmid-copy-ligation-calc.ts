import assert from "node:assert/strict";
import { computeLigation, computePlasmidCopy } from "../src/lib/plasmid-copy-ligation-calc";
let passed = 0;
const copy = computePlasmidCopy({ ng: 100, lengthBp: 5000, volumeUl: 10 });
// 100e-9 g * 6.02214076e23 / (5000*660) = 1.8249e10 copies.
assert.equal(copy.ok, true);
if (copy.ok) {
  assert.ok(Math.abs(copy.copies - 1.82489e10) / 1.82489e10 < 1e-4, `${copy.copies}`);
  assert.ok(Math.abs((copy.copiesPerUl ?? 0) - copy.copies / 10) < 1e-3);
}
passed++;
const lig = computeLigation({ vectorNg: 50, vectorBp: 3000, insertBp: 1000, molarRatio: 3 });
assert.equal(lig.ok, true);
if (lig.ok) {
  assert.ok(Math.abs(lig.insertNg - 50) < 1e-12);
  assert.ok(Math.abs(lig.insertFmol - 3 * lig.vectorFmol) < 1e-9);
}
passed++;
assert.equal(computePlasmidCopy({ ng: 0, lengthBp: 5000 }).ok, false);
assert.equal(computeLigation({ vectorNg: 50, vectorBp: 0, insertBp: 1000 }).ok, false);
passed++;
console.log(`plasmid-copy-ligation-calc: ${passed}/3 checks passed`);
