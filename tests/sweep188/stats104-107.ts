// Sweep 188 lane B pins (Batches 104-107 stats). UNRUN by design:
// code-reading sweep, no builds/test runs to find or verify bugs.
import assert from "node:assert/strict";
import { computeCuzickTrend } from "../../src/stats/grouped/cuzick-trend-test";
import { computeRepeatedMedian } from "../../src/stats/xy/repeated-median-regression";
import { parseAbundancePairText } from "../../src/stats/column/bray-curtis-jaccard-dissimilarity";
import { computeRobustLocation } from "../../src/stats/column/huber-biweight-location";
import { computeBoschloo } from "../../src/stats/contingency/boschloo-exact-test";
import { computeTotalDeviationIndex, parsePairedDeltaText } from "../../src/stats/grouped/total-deviation-index";

// Cuzick: score range overflowing to Infinity must not NaN the statistic.
const cz = computeCuzickTrend({ groups: [
  { score: -1e308, values: [1, 2] }, { score: 0, values: [3, 4] }, { score: 1e308, values: [5, 6] },
] });
assert.ok(cz.ok && Number.isFinite(cz.z) && cz.z > 0);
assert.ok(!computeCuzickTrend({ groups: [
  { score: 0, values: Array(20000).fill(1) },
  { score: 1, values: Array(20000).fill(2) },
  { score: 2, values: Array(20000).fill(3) },
] }).ok);

// Repeated median: x and y ~1e200 with slope 1 must not overflow OLS.
const rm = computeRepeatedMedian({ x: [1e200, 2e200, 3e200, 4e200], y: [1e200, 2e200, 3e200, 4e200] });
assert.ok(rm.ok && rm.slope === 1 && rm.intercept === 0 && rm.olsSlope === 1 && rm.residualMad === 0);
const rmDemo = computeRepeatedMedian({ x: [1, 2, 3, 4, 5], y: [3, 5, 7, 9, 100] });
assert.ok(rmDemo.ok && rmDemo.slope === 2 && rmDemo.intercept === 1);

// Bray-Curtis parser: a colon prefix that is not the expected label must
// error, never be silently stripped (dropping data / accepting wrong rows).
assert.ok(!parseAbundancePairText("C: 1,2\nB: 3,4").ok);
assert.ok(!parseAbundancePairText("1: 2,3\nB: 4,5").ok);
assert.ok(parseAbundancePairText("1,2\n3,4").ok);
assert.ok(parseAbundancePairText("A: 1,2\nB: 3,4").ok);

// Huber: all-zero input table carries the same rows as the main branch.
const hz = computeRobustLocation({ values: [0, 0, 0, 0, 0] });
assert.ok(hz.ok && hz.tableData.rows.some((r) => r[0] === "MAD (scaled)"));

// Boschloo: reported nuisance pi lies in [0,1] and p stays <= Fisher p here.
const bo = computeBoschloo({ a: 8, b: 2, c: 3, d: 7 });
assert.ok(bo.ok && bo.nuisanceAtMax >= 0 && bo.nuisanceAtMax <= 1 && bo.boschlooP < bo.fisherP);

// TDI: identical methods (TDI90 = 0, default delta = 0) must succeed.
const identical = computeTotalDeviationIndex({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5] });
assert.ok(identical.ok && identical.tdi90 === 0 && identical.delta === 0 && identical.coverage === 1);
const nearIdentical = computeTotalDeviationIndex({
  x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], y: [1, 2, 3, 4, 5, 6, 7, 8, 9, 15],
});
assert.ok(nearIdentical.ok && nearIdentical.tdi90 === 0 && nearIdentical.coverage === 0.9);
assert.ok(!computeTotalDeviationIndex({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5], delta: -1 }).ok);
// TDI bias overflow: every difference is 1e308, bias is representable.
const bigBias = computeTotalDeviationIndex({ x: [0, 0, 0, 0, 0], y: [1e308, 1e308, 1e308, 1e308, 1e308] });
assert.ok(bigBias.ok && bigBias.bias === 1e308 && bigBias.sdDiff === 0);
// TDI parser: only an explicit a,b header is skipped; corrupt rows error.
assert.ok(!parsePairedDeltaText("foo,bar\n10,11\n20,21\n30,31\n40,41\n50,51").ok);
assert.ok(!parsePairedDeltaText("NaN,NaN\n10,11\n20,21\n30,31\n40,41\n50,51").ok);
assert.ok(parsePairedDeltaText("a,b\n10,11\n20,21\n30,31\n40,41\n50,51").ok);
const withDeltaHeader = parsePairedDeltaText("delta,2\na,b\n10,11\n20,21\n30,31\n40,41\n50,51");
assert.ok(withDeltaHeader.ok && withDeltaHeader.delta === 2 && withDeltaHeader.x.length === 5);

console.log("sweep188 stats104-107 pins passed (UNRUN at authoring).");
