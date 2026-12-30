import assert from "node:assert/strict";
import { computeLillieforsKsNormal, parseLillieforsSeriesText } from "../src/stats/column/lilliefors-ks-normal";

const p = parseLillieforsSeriesText("1 1 1 2 2 2 3 10 40 100");
assert.ok(p.ok);
const r = computeLillieforsKsNormal(p);
assert.ok(r.ok && r.n === 10 && r.dStat > r.dCrit05 && r.pValue < 0.05 && Number.isFinite(r.stephensK));
assert.ok(!parseLillieforsSeriesText("1 2 3 4").ok);
assert.ok(!parseLillieforsSeriesText("1 2 NaN 4 5").ok);
assert.ok(!computeLillieforsKsNormal({ values: [5, 5, 5, 5, 5] }).ok);
console.log("1/1 lilliefors-ks-normal tests passed.");
