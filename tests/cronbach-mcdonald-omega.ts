/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCronbachMcdonaldOmega, parseCronbachOmegaMatrix } from "../src/stats/column/cronbach-mcdonald-omega";

const raw = "Q1,Q2,Q3,Q4\n4,4,5,4\n2,3,2,2\n5,4,5,5\n3,3,2,3\n4,5,4,4\n1,2,1,2\n3,4,3,3\n5,5,4,5";
const p = parseCronbachOmegaMatrix(raw);
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeCronbachMcdonaldOmega({ matrix: p.matrix, itemNames: p.itemNames });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.mcdonaldOmegaTotal > 0.8 && r.mcdonaldOmegaTotal <= 1);
    assert.ok(r.cronbachAlpha > 0.8 && r.cronbachAlpha <= 1);
    assert.ok(r.alphaCiLo < r.cronbachAlpha && r.alphaCiHi > r.cronbachAlpha);
    assert.equal(r.items.length, 4);
    assert.equal(r.tableData.columns.length, 3);
  }
}
assert.equal(parseCronbachOmegaMatrix("NaN,Q2,Q3\n1,2,3\n4,5,6\n7,8,9\n2,3,4").ok, false);
assert.equal(computeCronbachMcdonaldOmega({ matrix: [[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]] }).ok, false);
console.log("1/1 cronbach-mcdonald-omega tests passed.");
