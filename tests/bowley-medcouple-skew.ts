import assert from "node:assert/strict";
import { computeBowleyMedcoupleSkew, parseSkewValuesText } from "../src/stats/column/bowley-medcouple-skew";

const sym = computeBowleyMedcoupleSkew({ values: [1, 2, 3, 4, 5, 6, 7] });
assert.ok(sym.ok && Math.abs(sym.bowley) < 1e-12 && Math.abs(sym.medcouple) < 1e-12 && sym.outlierCount === 0);
const right = computeBowleyMedcoupleSkew({ values: [1.2, 1.5, 1.7, 1.9, 2.1, 2.4, 2.9, 3.8, 5.6, 9.2] });
assert.ok(right.ok && right.bowley > 0 && right.medcouple > 0 && right.upperFence > right.q3);
const left = computeBowleyMedcoupleSkew({ values: [-9.2, -5.6, -3.8, -2.9, -2.4, -2.1, -1.9, -1.7, -1.5, -1.2] });
assert.ok(left.ok && left.medcouple < 0 && Math.abs(left.medcouple + (right.ok ? right.medcouple : 0)) < 1e-9);
assert.ok(!parseSkewValuesText("1, 2, NaN, 4, 5").ok);
assert.ok(!computeBowleyMedcoupleSkew({ values: [2, 2, 2, 2, 2] }).ok);
console.log("1/1 bowley-medcouple-skew tests passed.");
