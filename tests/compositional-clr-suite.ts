import assert from "node:assert/strict";
import {
  analyzeCompositionalClr,
  parseCompositionalTable,
} from "../src/stats/multiple/compositional-clr-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("CLR zero-sum theorem and exact scale invariance under 100x multiplication", () => {
  const res = analyzeCompositionalClr({
    matrix: [
      [10, 20, 30, 40],
      [1000, 2000, 3000, 4000],
      [50, 10, 20, 20],
    ],
  });
  assert.ok(res.ok);
  for (const row of res.clrMatrix) {
    const sum = row.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum) < 1e-12);
  }
  assert.ok(Math.abs(res.aitchisonMatrix[0][1]) < 1e-12);
  assert.ok(res.aitchisonMatrix[0][2] > 0.5);
});

check("equal parts yield H'=ln(D), Simpson=1-1/D, Pielou=1, and Aitchison=0", () => {
  const res = analyzeCompositionalClr({
    matrix: [
      [25, 25, 25, 25],
      [5, 5, 5, 5],
    ],
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.shannon[0] - Math.log(4)) < 1e-12);
  assert.ok(Math.abs(res.simpson[0] - 0.75) < 1e-12);
  assert.ok(Math.abs(res.pielou[0] - 1) < 1e-12);
  assert.ok(Math.abs(res.aitchisonMatrix[0][1]) < 1e-12);
});

check("replaces zeros with pseudocount and rejects negative values / invalid input", () => {
  const zeroRes = analyzeCompositionalClr({
    matrix: [
      [10, 0, 20],
      [5, 5, 10],
    ],
    pseudocount: 0.5,
  });
  assert.ok(zeroRes.ok);
  assert.equal(zeroRes.zerosReplaced, 1);
  assert.ok(zeroRes.closedRows[0][1] > 0);

  assert.equal(analyzeCompositionalClr({ matrix: [[-1, 5], [2, 3]] }).ok, false);
  assert.equal(analyzeCompositionalClr({ matrix: [[1, 2], [3, 4]], pseudocount: 0 }).ok, false);
  assert.equal(parseCompositionalTable("1, 2").ok, false);
  assert.equal(parseCompositionalTable("1, -2\n3, 4").ok, false);
});

console.log(`compositional-clr-suite: ${passed} passed`);
