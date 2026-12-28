/// <reference types="node" />
import assert from "node:assert/strict";
import { computeSomersDGoodmanKruskal, parseOrderedContingencyText } from "../src/stats/contingency/somers-d-goodman-kruskal";

const p = parseOrderedContingencyText("18,6,2\n5,16,7\n1,5,20");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeSomersDGoodmanKruskal({ table: p.table });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.gamma > 0.7 && r.somersDYx > 0.5 && r.pGamma < 0.0001);
}
assert.equal(parseOrderedContingencyText("-1,2\n3,4").ok, false);
console.log("1/1 somers-d-goodman-kruskal tests passed.");
