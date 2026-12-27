import assert from "node:assert/strict";
import { fitLinearDiscriminant, parseLdaRows } from "../src/stats/multiple/linear-discriminant-suite";

// Check 1: Well-separated 2-class 2D data achieves high LOO accuracy & significant separation
const sepRows = [
  { label: "Ctrl", features: [1.2, 2.1] },
  { label: "Ctrl", features: [1.8, 1.9] },
  { label: "Ctrl", features: [2.0, 2.4] },
  { label: "Ctrl", features: [1.5, 2.8] },
  { label: "Ctrl", features: [2.3, 2.0] },
  { label: "Ctrl", features: [1.7, 2.3] },
  { label: "Treat", features: [4.8, 5.2] },
  { label: "Treat", features: [5.2, 4.9] },
  { label: "Treat", features: [4.5, 5.6] },
  { label: "Treat", features: [5.4, 5.1] },
  { label: "Treat", features: [4.9, 4.7] },
  { label: "Treat", features: [5.1, 5.5] },
];
const rSep = fitLinearDiscriminant(sepRows, ["A", "B"]);
assert.equal(rSep.ok, true);
assert.ok(rSep.looAccPct >= 90);
assert.ok(rSep.pValue < 0.01);
assert.ok(rSep.mahalanobisD2 > 0);
assert.ok(rSep.wilksLambda < 0.5);

// Check 2: Overlapping identical-mean classes yield p > 0.2
const ovRows = [
  { label: "A", features: [1, 2] },
  { label: "A", features: [2, 1] },
  { label: "A", features: [3, 4] },
  { label: "A", features: [4, 3] },
  { label: "B", features: [1, 2] },
  { label: "B", features: [2, 1] },
  { label: "B", features: [3, 4] },
  { label: "B", features: [4, 3] },
];
const rOv = fitLinearDiscriminant(ovRows);
assert.equal(rOv.ok, true);
assert.ok(rOv.pValue > 0.2);

// Check 3: Validation guards
assert.equal(
  fitLinearDiscriminant([
    ...sepRows,
    { label: "Third", features: [9, 9] },
    { label: "Third", features: [9, 8] },
    { label: "Third", features: [8, 9] },
  ]).ok,
  false,
);
assert.equal(fitLinearDiscriminant(sepRows.slice(0, 8)).ok, false);
assert.equal(parseLdaRows("A, 1, bad").ok, false);

console.log("linear-discriminant-suite: 3/3 checks passed");
