/// <reference types="node" />
import assert from "node:assert/strict";
import { computePetoOddsMetaRare, parsePetoStudiesText } from "../src/stats/contingency/peto-odds-meta-rare";

const p = parsePetoStudiesText("study,e1,n1,e0,n0\nTrialA,2,100,6,100\nTrialB,0,80,3,80\nTrialC,1,120,5,120");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computePetoOddsMetaRare({ studies: p.studies });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.petoOr < 0.5 && r.pValue < 0.05 && r.studiesIncluded === 3);
}
assert.equal(parsePetoStudiesText("S1,5,4,1,10\nS2,1,10,1,10").ok, false);
console.log("1/1 peto-odds-meta-rare tests passed.");
