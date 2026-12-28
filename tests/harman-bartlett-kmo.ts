/// <reference types="node" />
import assert from "node:assert/strict";
import { computeHarmanBartlettKmo, parseKmoMatrixText } from "../src/stats/column/harman-bartlett-kmo";

const raw = "X1,X2,X3,X4\n10,12,21,20\n14,15,29,31\n11,10,23,21\n18,20,35,38\n15,17,30,32\n9,8,18,17\n21,22,40,42\n13,14,25,27";
const p = parseKmoMatrixText(raw);
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeHarmanBartlettKmo({ matrix: p.matrix, varNames: p.varNames });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.overallKmo > 0.5 && r.overallKmo <= 1);
    assert.ok(r.bartlettP < 0.001);
    assert.equal(r.eigenvalues.length, 4);
  }
}
assert.equal(parseKmoMatrixText("NaN,X2,X3\n1,2,3\n4,5,6\n7,8,9\n2,3,4\n5,6,7\n8,9,1").ok, false);
console.log("1/1 harman-bartlett-kmo tests passed.");
