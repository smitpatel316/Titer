import assert from "node:assert/strict";
import { fitCanonicalCorrelation, parseCcaRows } from "../src/stats/multiple/canonical-correlation-suite";

// Check 1: Strongly coupled 2x2 blocks give rho1 > 0.85, Wilks < 0.3, p < 0.01
const coupled = [
  [-1.8, -0.5, -1.6, -1.2],
  [-1.3, 0.4, -1.0, -0.8],
  [-0.9, -0.7, -1.1, -0.9],
  [-0.5, 0.8, -0.2, -0.1],
  [-0.2, -0.4, -0.3, -0.5],
  [0.1, 0.6, 0.3, 0.4],
  [0.5, -0.8, 0.1, 0.0],
  [0.8, 0.3, 0.9, 0.7],
  [1.2, -0.2, 1.0, 1.1],
  [1.6, 0.9, 1.8, 1.5],
  [1.9, -0.5, 1.5, 1.2],
  [0.3, 0.1, 0.4, 0.2],
];
const rc = fitCanonicalCorrelation(coupled);
assert.equal(rc.ok, true);
assert.ok(rc.rho1 > 0.85, `rho1=${rc.rho1}`);
assert.ok(rc.wilksLambda < 0.3, `wilks=${rc.wilksLambda}`);
assert.ok(rc.pValue < 0.01, `p=${rc.pValue}`);

// Check 2: Orthogonal independent blocks give p > 0.2
const indep = [
  [1, 0, 1, 1],
  [1, 0, -1, -1],
  [-1, 0, 1, -1],
  [-1, 0, -1, 1],
  [0, 1, 1, -1],
  [0, 1, -1, 1],
  [0, -1, 1, 1],
  [0, -1, -1, -1],
  [1, 1, 0, 0],
  [-1, -1, 0, 0],
  [1, -1, 0, 0],
  [-1, 1, 0, 0],
];
const ri = fitCanonicalCorrelation(indep);
assert.equal(ri.ok, true);
assert.ok(ri.pValue > 0.2, `indep p=${ri.pValue}`);

// Check 3: Validation guards
assert.equal(fitCanonicalCorrelation(coupled.slice(0, 6)).ok, false);
assert.equal(
  fitCanonicalCorrelation(coupled.map((r) => [r[0], r[0] * 2, r[2], r[3]])).ok,
  false,
);
assert.equal(parseCcaRows("1, 2, 3").ok, false);

console.log("canonical-correlation-suite: 3/3 checks passed");
