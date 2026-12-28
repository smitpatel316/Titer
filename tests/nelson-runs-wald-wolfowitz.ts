/// <reference types="node" />
import assert from "node:assert/strict";
import { computeNelsonRunsWaldWolfowitz, parseSequenceValuesText } from "../src/stats/column/nelson-runs-wald-wolfowitz";

const p = parseSequenceValuesText("10.1, 9.8, 10.4, 9.6, 10.2, 9.9, 10.5, 9.7, 10.3, 9.5, 10.6, 9.8");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeNelsonRunsWaldWolfowitz({ values: p.values });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.runs > r.expectedRuns && r.vonNeumannEta > 2.5);
}
assert.equal(parseSequenceValuesText("1,2,3").ok, false);
console.log("1/1 nelson-runs-wald-wolfowitz tests passed.");
