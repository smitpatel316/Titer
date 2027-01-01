// Sweep 207 pins (UNRUN at filing; drain runs): whole-count tolerance is
// scale-aware, so exact whole counts at large magnitude are not rejected
// by an absolute 1e-9 epsilon below one float ulp.
import assert from "node:assert/strict";
import { computeAlqCount } from "../../src/lib/aliquot-count-check-calc";
import { computeCdoCycles } from "../../src/lib/cumulative-dose-check-calc";
import { computeGbvGels } from "../../src/lib/gel-buffer-volume-check-calc";
import { computePrkCountBelow } from "../../src/lib/percentile-rank-percent-check-calc";

// 995902842.501 / 99.981 = 9960921 exactly in decimal; float dust is
// ~1.9e-9, above the old absolute tolerance.
const alq = computeAlqCount({ totalVolumeUl: 995902842.501, aliquotVolumeUl: 99.981 });
assert.ok(alq.ok && alq.aliquotCount === 9960921, "large whole aliquot count accepted");
// Round trip: 618034535 / 618069160 as a percent, back to a count.
const prk = computePrkCountBelow({ percentileRankPercent: 99.99439787612118, totalCount: 618069160 });
assert.ok(prk.ok && prk.countBelow === 618034535, "large whole count-below accepted");
// Genuinely fractional implied counts still reject.
assert.ok(!computeAlqCount({ totalVolumeUl: 100, aliquotVolumeUl: 30 }).ok);
assert.ok(!computePrkCountBelow({ percentileRankPercent: 33.3, totalCount: 60 }).ok);
assert.ok(!computeCdoCycles({ cumulativeDoseMg: 100, dosePerCycleMg: 30 }).ok);
assert.ok(!computeGbvGels({ totalBufferMl: 1000, bufferPerGelMl: 300 }).ok);
// Small exact wholes still pass.
assert.ok(computeCdoCycles({ cumulativeDoseMg: 450, dosePerCycleMg: 75 }).ok);
assert.ok(computeGbvGels({ totalBufferMl: 2000, bufferPerGelMl: 500 }).ok);
// Fractional implied counts at large magnitude still reject (scaled
// tolerance must not widen into genuine fractions; CR #1049).
assert.ok(!computeAlqCount({ totalVolumeUl: 9999999.000001, aliquotVolumeUl: 1 }).ok);
assert.ok(!computePrkCountBelow({ percentileRankPercent: 60.0000000001, totalCount: 1e9 }).ok);
console.log("ok   sweep207 math tests passed");
