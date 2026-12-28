/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMultivariateMardiaSkew, parseMardiaMatrixText } from "../src/stats/column/multivariate-mardia-skew";

const p = parseMardiaMatrixText("X,Y\n1.0,2.1\n2.1,3.9\n2.8,6.2\n4.2,7.9\n5.0,10.1\n3.5,6.8\n1.8,3.4\n4.6,9.2");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeMultivariateMardiaSkew({ matrix: p.matrix });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(Number.isFinite(r.b1pSkew) && Number.isFinite(r.b2pKurt) && r.skewDf === 4);
}
assert.equal(computeMultivariateMardiaSkew({ matrix: [[1, 2], [2, 4], [3, 6], [4, 8], [5, 10], [6, 12]] }).ok, false);
console.log("1/1 multivariate-mardia-skew tests passed.");
