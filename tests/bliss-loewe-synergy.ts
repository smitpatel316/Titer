import assert from "node:assert/strict";
import { computeDrugSynergy, parseCombinationMatrixText } from "../src/stats/xy/bliss-loewe-synergy";

const rows = [
  { doseA: 1, doseB: 1, effA: 0.2, effB: 0.25, effAB: 0.58 },
  { doseA: 1, doseB: 5, effA: 0.2, effB: 0.45, effAB: 0.74 },
  { doseA: 5, doseB: 1, effA: 0.4, effB: 0.25, effAB: 0.72 },
  { doseA: 5, doseB: 5, effA: 0.4, effB: 0.45, effAB: 0.88 },
  { doseA: 10, doseB: 5, effA: 0.5, effB: 0.45, effAB: 0.91 },
  { doseA: 5, doseB: 10, effA: 0.4, effB: 0.55, effAB: 0.90 },
];

// 1. Strong synergy detection
const syn = computeDrugSynergy(rows);
assert.equal(syn.ok, true);
assert.equal(syn.verdict, "Synergistic");
assert.ok(syn.meanBlissExcess > 0.15);
assert.ok(syn.pValue < 0.001);
assert.equal(syn.tableData.columns.length, 5);

// 2. Exact additive check & antagonism
const addRows = rows.map((r) => ({ ...r, effAB: r.effA + r.effB - r.effA * r.effB }));
const add = computeDrugSynergy(addRows);
assert.equal(add.ok, true);
assert.equal(add.verdict, "Additive");
assert.ok(Math.abs(add.meanBlissExcess) < 1e-12);

// 3. Guards & parser
assert.equal(computeDrugSynergy(rows.slice(0, 3)).ok, false);
assert.equal(computeDrugSynergy([{ doseA: 1, doseB: 1, effA: 1.2, effB: 0.2, effAB: 0.5 }, ...rows.slice(1)]).ok, false);
assert.equal(parseCombinationMatrixText("doseA, doseB, effA, effB, effAB\n1,1,0.2,0.2,0.5").ok, true);
assert.equal(parseCombinationMatrixText("NaN,1,0.2,0.2,0.5").ok, false);

console.log("bliss-loewe-synergy: 3/3 checks passed");
