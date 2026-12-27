import assert from "node:assert/strict";
import { computeMantelTest, parseMatrixText } from "../src/stats/multiple/mantel-matrix-test";
let passed = 0;
const A = [[0,1,4,5,9],[1,0,3,4,8],[4,3,0,1,5],[5,4,1,0,4],[9,8,5,4,0]];
const ident = computeMantelTest(A, A, { permutations: 999, seed: 42 });
assert.equal(ident.ok, true);
if (ident.ok) { assert.ok(Math.abs(ident.r - 1) < 1e-12); assert.ok(ident.pGreater <= 0.01); assert.equal(ident.pairs, 10); }
passed++;
const neg = A.map((row, i) => row.map((v, j) => (i === j ? 0 : -v)));
const anti = computeMantelTest(A, neg, { permutations: 999, seed: 42 });
assert.equal(anti.ok, true);
if (anti.ok) { assert.ok(Math.abs(anti.r + 1) < 1e-12); assert.ok(anti.pGreater > 0.99); assert.ok(anti.pTwoSided <= 0.01); }
passed++;
const sq = A.map((row) => row.map((v) => v * v));
const spear = computeMantelTest(A, sq, { method: "spearman", permutations: 199, seed: 7 });
assert.equal(spear.ok, true);
if (spear.ok) assert.ok(Math.abs(spear.r - 1) < 1e-12);
const again = computeMantelTest(A, sq, { method: "spearman", permutations: 199, seed: 7 });
assert.deepEqual(again, spear); // seeded reproducibility
passed++;
assert.equal(computeMantelTest([[0,1],[1,0]], A).ok, false);
assert.equal(computeMantelTest(A, [[0,1,2,3,4],[9,0,2,3,4],[2,2,0,3,4],[3,3,3,0,4],[4,4,4,4,0]]).ok, false); // asymmetric B
assert.equal(computeMantelTest(A, A, { method: "kendall" }).ok, false);
assert.equal(computeMantelTest(A, A, { permutations: 50 }).ok, false);
const flat = A.map((row, i) => row.map((_, j) => (i === j ? 0 : 1)));
assert.equal(computeMantelTest(A, flat).ok, false); // zero variance
assert.equal(parseMatrixText("0, 1\n1, 0").ok, true);
assert.equal(parseMatrixText("0, x\n1, 0").ok, false);
passed++;
console.log(`mantel-matrix-test: ${passed}/4 checks passed`);
