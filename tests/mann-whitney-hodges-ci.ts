/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMannWhitneyHodges, parseTwoGroupText } from "../src/stats/column/mann-whitney-hodges-ci";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("tie-corrected Mann-Whitney U, HL shift, A12, rank-biserial", () => {
  const pr = parseTwoGroupText("A: 12.1, 13.4, 14.0, 13.4, 15.2\nB: 9.8, 10.2, 11.0, 10.5, 9.9");
  assert.ok(pr.ok);
  const r = computeMannWhitneyHodges({ groupA: pr.groupA, groupB: pr.groupB });
  assert.ok(r.ok && r.varghaDelaneyA12 === 1 && r.rankBiserial === 1 && r.pValue < 0.02);
  assert.ok(r.ciLow <= r.hodgesLehmannShift && r.hodgesLehmannShift <= r.ciHigh);
});
c("guards identical groups and non-finite input", () => {
  assert.ok(!computeMannWhitneyHodges({ groupA: [5, 5], groupB: [5, 5] }).ok);
  assert.ok(!parseTwoGroupText("A: 1, bad\nB: 2, 3").ok);
});
console.log(`\n${p}/${p} checks passed.`);
