/// <reference types="node" />
import assert from "node:assert/strict";
import { computeStuartMaxwell, parseSquareMatrixText } from "../src/stats/column/mcnemar-stuart-maxwell";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("3x3 Stuart-Maxwell and Bhapkar tests + 2x2 McNemar mid-p", () => {
  const pr = parseSquareMatrixText("20,5,1\n2,18,4\n0,3,22");
  assert.ok(pr.ok);
  const r = computeStuartMaxwell({ matrix: pr.matrix });
  assert.ok(r.ok && r.df === 2 && r.stuartMaxwellQ > 0 && r.bhapkarW >= r.stuartMaxwellQ && r.mcnemarMidP === null);
  const m2 = computeStuartMaxwell({ matrix: [[10, 12], [2, 15]] });
  assert.ok(m2.ok && m2.mcnemarMidP !== null && m2.mcnemarMidP < 0.02);
});
c("guards zero off-diagonal and non-square input", () => {
  assert.ok(!computeStuartMaxwell({ matrix: [[5, 0], [0, 5]] }).ok);
  assert.ok(!parseSquareMatrixText("1,2,3\n4,5,6").ok);
});
console.log(`\n${p}/${p} checks passed.`);
