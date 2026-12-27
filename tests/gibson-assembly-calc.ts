import assert from "node:assert/strict";
import {
  computeGibsonAssembly,
  computeGoldenGate,
  computeT4Ligation,
  ngToPmol,
} from "../src/lib/gibson-assembly-calc";

let passed = 0;

// 1. Exact Gibson multi-insert pmol & ng stoichiometry + NEB window
const gib = computeGibsonAssembly({
  vectorBp: 5000,
  vectorNg: 100,
  insertBps: [1200, 800],
  molarRatio: 2,
});
assert.equal(gib.ok, true);
if (gib.ok) {
  const expectedVecPmol = ngToPmol(100, 5000);
  assert.ok(Math.abs(gib.vectorPmol - expectedVecPmol) < 1e-12);
  assert.ok(Math.abs(gib.inserts[0].ng - 48) < 1e-9);
  assert.ok(Math.abs(gib.inserts[1].ng - 32) < 1e-9);
  assert.ok(Math.abs(gib.totalPmol - expectedVecPmol * 5) < 1e-12);
  assert.equal(gib.status, "Optimal (0.05–0.20 pmol)");
}
passed++;

// 2. Exact Golden Gate prep
const gg = computeGoldenGate({
  vectorBp: 4000,
  vectorNg: 80,
  nInserts: 3,
  avgInsertBp: 1000,
  molarRatio: 2,
});
assert.equal(gg.ok, true);
if (gg.ok) {
  assert.ok(Math.abs(gg.insertNgEach - 40) < 1e-9);
  assert.ok(Math.abs(gg.totalDnaNg - 200) < 1e-9);
}
passed++;

// 3. Exact T4 ligation mass + strict rejections
const lig = computeT4Ligation({ vectorBp: 5000, vectorNg: 50, insertBp: 1000, molarRatio: 3 });
assert.equal(lig.ok, true);
if (lig.ok) {
  assert.ok(Math.abs(lig.insertNg - 30) < 1e-9);
  assert.ok(Math.abs(lig.totalNg - 80) < 1e-9);
}
assert.equal(computeGibsonAssembly({ vectorBp: 0, vectorNg: 100, insertBps: [500], molarRatio: 2 }).ok, false);
assert.equal(computeGoldenGate({ vectorBp: 4000, vectorNg: 80, nInserts: 1.5, avgInsertBp: 1000, molarRatio: 2 }).ok, false);
assert.equal(computeT4Ligation({ vectorBp: 5000, vectorNg: 50, insertBp: -10, molarRatio: 3 }).ok, false);
passed++;

console.log(`gibson-assembly-calc: ${passed}/3 checks passed`);
