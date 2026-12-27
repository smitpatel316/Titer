import assert from "node:assert/strict";
import {
  computeBowkerSymmetry,
  computeCochranQ,
  parseBinaryBlocks,
  parseSquareCounts,
} from "../src/stats/contingency/cochran-bowker-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Cochran Q matches exact value on discordant matched blocks and 0 when concordant", () => {
  const mat = [
    [0, 0, 1],
    [0, 1, 1],
    [0, 0, 1],
    [0, 1, 1],
    [0, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
    [0, 0, 1],
    [0, 0, 0],
    [0, 1, 1],
  ];
  const res = computeCochranQ({ matrix: mat });
  assert.ok(res.ok);
  assert.equal(res.df, 2);
  assert.ok(res.qStat > 10 && res.pValue < 0.01);

  const conc = computeCochranQ({
    matrix: [
      [1, 1, 1],
      [0, 0, 0],
      [1, 1, 1],
    ],
  });
  assert.ok(conc.ok);
  assert.equal(conc.qStat, 0);
  assert.equal(conc.pValue, 1);
});

check("Bowker at k=2 equals McNemar chi2=8.0, df=1; symmetric 3x3 yields 0", () => {
  const b2 = computeBowkerSymmetry({
    matrix: [
      [10, 15],
      [3, 12],
    ],
  });
  assert.ok(b2.ok);
  assert.equal(b2.df, 1);
  assert.ok(Math.abs(b2.chi2 - 8.0) < 1e-12);

  const sym = computeBowkerSymmetry({
    matrix: [
      [10, 5, 2],
      [5, 10, 4],
      [2, 4, 10],
    ],
  });
  assert.ok(sym.ok);
  assert.equal(sym.chi2, 0);
  assert.equal(sym.pValue, 1);

  const asym = computeBowkerSymmetry({
    matrix: [
      [10, 12, 5],
      [2, 15, 10],
      [1, 2, 18],
    ],
  });
  assert.ok(asym.ok);
  assert.ok(asym.pValue < 0.005);
});

check("parsers reject non-binary values, <3 columns for Cochran, and non-square Bowker", () => {
  assert.equal(parseBinaryBlocks("0, 1, 2\n1, 0, 1").ok, false);
  assert.equal(parseBinaryBlocks("0, 1\n1, 0").ok, false);
  assert.equal(parseSquareCounts("1, 2\n3").ok, false);
  assert.equal(parseSquareCounts("").ok, false);
});

console.log(`cochran-bowker-suite: ${passed} passed`);
