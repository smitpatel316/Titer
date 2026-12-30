import assert from "node:assert/strict";
import { computeAbbeVonNeumannRatio, parseAbbeSeriesText } from "../src/stats/column/abbe-von-neumann-ratio";

const p = parseAbbeSeriesText("1 2 3 4 5 6 7 8 9 10");
assert.ok(p.ok);
const r = computeAbbeVonNeumannRatio(p);
assert.ok(
  r.ok &&
    r.n === 10 &&
    Math.abs(r.eta - 9 / 82.5) < 1e-9 &&
    Math.abs(r.abbeR - r.eta / 2) < 1e-9 &&
    r.zScore < -3 &&
    r.pValue < 0.01,
);
assert.ok(!parseAbbeSeriesText("1 2 3 4").ok);
assert.ok(!parseAbbeSeriesText("1 2 NaN 4 5").ok);
assert.ok(!computeAbbeVonNeumannRatio({ values: [5, 5, 5, 5, 5] }).ok);
console.log("1/1 abbe-von-neumann-ratio tests passed.");
