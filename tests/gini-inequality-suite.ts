import assert from "node:assert/strict";
import { computeGiniInequality, parseInequalityValuesText } from "../src/stats/column/gini-inequality-suite";

const equal = computeGiniInequality({ values: [10, 10, 10, 10, 10] });
assert.ok(equal.ok && Math.abs(equal.gini) < 1e-12 && Math.abs(equal.theilT) < 1e-12);
const r = computeGiniInequality({ values: [12, 18, 22, 25, 30, 38, 45, 60, 85, 140] });
assert.ok(r.ok && r.gini > 0.3 && r.gini < 0.45 && r.atkinson1 > r.atkinson05 && r.palma !== null && r.palma > 1);
const zeros = computeGiniInequality({ values: [0, 0, 10, 20, 30] });
assert.ok(zeros.ok && zeros.theilL === null && zeros.atkinson1 === 1);
assert.ok(!parseInequalityValuesText("1, -2, 3, 4").ok);
console.log("1/1 gini-inequality-suite tests passed.");
