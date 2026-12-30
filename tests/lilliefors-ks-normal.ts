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
// Sweep195: scale invariance at extreme magnitudes.
import { computeLillieforsKsNormal as lf195 } from "../src/stats/column/lilliefors-ks-normal";
const lfBase = [1, 1, 1, 2, 2, 2, 3, 10, 40, 100];
const lfRef = lf195({ values: lfBase });
for (const s of [1e200, 1e-200]) {
  const r195 = lf195({ values: lfBase.map((v) => v * s) });
  assert.ok(r195.ok && lfRef.ok && Math.abs(r195.dStat - lfRef.dStat) < 1e-9, `Lilliefors scale ${s}`);
}
