import assert from "node:assert/strict";
import { computeCoxStuartTrendSign, parseCoxStuartText } from "../src/stats/column/cox-stuart-trend-sign";

const p = parseCoxStuartText("1 2 3 4 5 6 7 8 9 10 11 12 13 14");
assert.ok(p.ok);
const r = computeCoxStuartTrendSign(p);
assert.ok(r.ok && r.nPlus === 7 && r.nMinus === 0 && r.pValue < 0.02 && r.direction.includes("Increasing"));
assert.ok(!parseCoxStuartText("1 2 3 4 5").ok);
assert.ok(!parseCoxStuartText("NaN 2 3 4 5 6").ok);
assert.ok(!computeCoxStuartTrendSign({ values: [5, 5, 5, 5, 5, 5] }).ok);
console.log("1/1 cox-stuart-trend-sign tests passed.");
