/// <reference types="node" />
import assert from "node:assert/strict";
import { computePageTrendRepeated, parsePageTrendMatrixText } from "../src/stats/column/page-trend-repeated";

const p = parsePageTrendMatrixText("D0,D1,D2,D3\n1,2,3,4\n1,3,2,4\n2,2,3,5\n1,2,4,5\n2,3,4,6");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computePageTrendRepeated({ matrix: p.matrix, condNames: p.condNames });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.zStat > 3 && r.pOneSided < 0.001 && r.friedmanChi2 > 10);
}
assert.equal(parsePageTrendMatrixText("NaN,D1,D2\n1,2,3\n4,5,6\n7,8,9").ok, false);
console.log("1/1 page-trend-repeated tests passed.");
