import assert from "node:assert/strict";
import { computeTschuprowT, parseContingencyMatrixText } from "../src/stats/column/tschuprow-t-contingency";

// Square 2x2 table => Tschuprow T === Cramer V
const sq = computeTschuprowT({ counts: [[30, 10], [10, 30]] });
assert.equal(sq.ok, true);
if (sq.ok) {
  assert.ok(Math.abs(sq.tschuprowT - sq.cramerV) < 1e-12);
  assert.ok(Math.abs(sq.tschuprowT - 0.5) < 1e-12);
  assert.equal(sq.tableData.columns.length, 3);
}

// Rectangular 2x3 table => T = V / 2^(1/4) < V
const rect = computeTschuprowT({ counts: [[30, 12, 8], [10, 28, 22]] });
assert.equal(rect.ok, true);
if (rect.ok) {
  assert.ok(Math.abs(rect.tschuprowT - rect.cramerV / Math.pow(2, 0.25)) < 1e-12);
  assert.ok(rect.sakodaCStar > rect.pearsonC);
}

// Reject zero row & non-rectangular input
assert.equal(computeTschuprowT({ counts: [[0, 0], [10, 20]] }).ok, false);
assert.equal(parseContingencyMatrixText("10 20\n30").ok, false);
console.log("ok   tschuprow-t-contingency tests passed");
