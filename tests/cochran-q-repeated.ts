/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCochranQRepeated, parseCochranQMatrixText } from "../src/stats/contingency/cochran-q-repeated";

const raw = "Base,Wk4,Wk8\n0,1,1\n0,0,1\n1,1,1\n0,1,1\n0,0,1\n0,1,0\n0,1,1\n0,0,1";
const p = parseCochranQMatrixText(raw);
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeCochranQRepeated({ matrix: p.matrix, condNames: p.condNames });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.qStat > 4 && r.pValue < 0.05);
    assert.equal(r.pairs.length, 3);
  }
}
assert.equal(computeCochranQRepeated({ matrix: [[0, 0, 0], [1, 1, 1], [0, 0, 0], [1, 1, 1]] }).ok, false);
console.log("1/1 cochran-q-repeated tests passed.");
