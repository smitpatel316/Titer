import assert from "node:assert/strict";
import { parseGrangerRows, runGrangerCausality } from "../src/stats/xy/granger-causality-suite";

let s = 123 >>> 0;
const rng = () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return (s / 4294967296) * 2 - 1;
};
const x: number[] = [];
const y: number[] = [];
let xv = 0;
let yv = 0;
for (let t = 0; t < 24; t++) {
  const xNext = 0.4 * xv + rng() * 1.2;
  const yNext = 0.75 * xv + 0.2 * yv + rng() * 0.4;
  xv = xNext;
  yv = yNext;
  x.push(xv);
  y.push(yv);
}

// Check 1: Unidirectional X -> Y
const r1 = runGrangerCausality(x, y, 1);
assert.equal(r1.ok, true);
assert.ok(r1.xToY.pValue < 0.01, `pXY=${r1.xToY.pValue}`);
assert.ok(r1.yToX.pValue > 0.05, `pYX=${r1.yToX.pValue}`);
assert.equal(r1.verdict, "X → Y");

// Check 2: Reversed series flips verdict to Y -> X
const r2 = runGrangerCausality(y, x, 1);
assert.equal(r2.ok, true);
assert.equal(r2.verdict, "Y → X");

// Check 3: Validation guards
assert.equal(runGrangerCausality(x, y, 0).ok, false);
assert.equal(runGrangerCausality(x.slice(0, 5), y.slice(0, 5), 1).ok, false);
assert.equal(parseGrangerRows("1, bad").ok, false);

console.log("granger-causality-suite: 3/3 checks passed");
