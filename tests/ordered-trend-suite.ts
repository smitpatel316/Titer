import assert from "node:assert/strict";
import {
  computeJonckheereTerpstra,
  computePageL,
  parseNumericMatrix,
  parseOrderedGroups,
} from "../src/stats/column/ordered-trend-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("JT gives exact J=jMax, tauJ=1 for strictly increasing groups and reversed symmetry", () => {
  const inc = computeJonckheereTerpstra([
    { name: "Low", values: [1, 2, 3] },
    { name: "Mid", values: [4, 5, 6] },
    { name: "High", values: [7, 8, 9] },
  ]);
  const dec = computeJonckheereTerpstra([
    { name: "High", values: [7, 8, 9] },
    { name: "Mid", values: [4, 5, 6] },
    { name: "Low", values: [1, 2, 3] },
  ]);
  assert.ok(inc.ok && dec.ok);
  assert.equal(inc.jStat, inc.jMax);
  assert.equal(inc.tauJ, 1);
  assert.ok(Math.abs(inc.z - 3.0) < 1e-12);
  assert.ok(inc.pIncreasing < 0.002);
  assert.equal(dec.jStat, 0);
  assert.equal(dec.tauJ, -1);
  assert.ok(Math.abs(dec.z + inc.z) < 1e-12);
});

check("constant ties yield z=0, pTwoSided=1; Page L matches exact 2*sqrt(2)", () => {
  const flat = computeJonckheereTerpstra([
    { name: "A", values: [5, 5, 5] },
    { name: "B", values: [5, 5, 5] },
    { name: "C", values: [5, 5, 5] },
  ]);
  assert.ok(flat.ok);
  assert.equal(flat.z, 0);
  assert.equal(flat.pTwoSided, 1);

  const page = computePageL([
    [1, 2, 3],
    [10, 20, 30],
    [5, 6, 7],
    [2, 4, 8],
  ]);
  assert.ok(page.ok);
  assert.equal(page.lStat, 56);
  assert.equal(page.muL, 48);
  assert.equal(page.varL, 8);
  assert.ok(Math.abs(page.z - 2 * Math.SQRT2) < 1e-12);
});

check("parsers and solvers reject <3 groups/cols, <2 values/rows, and empty input", () => {
  assert.equal(parseOrderedGroups("A: 1, 2\nB: 3, 4").ok, false);
  assert.equal(parseOrderedGroups("A: 1\nB: 2, 3\nC: 4, 5").ok, false);
  assert.equal(parseNumericMatrix("1, 2\n3, 4").ok, false);
  assert.equal(parseNumericMatrix("").ok, false);
});

console.log(`ordered-trend-suite: ${passed} passed`);
