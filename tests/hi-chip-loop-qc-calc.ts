import assert from "node:assert/strict";
import { computeHiChipArtifactQc, computeHiChipEnrichQc, computeHiChipMix } from "../src/lib/hi-chip-loop-qc-calc";

const m = computeHiChipMix({ sampleCount: 4, cellsPerRxnMillions: 5, mboiUnitsPerRxn: 375, antibodyUgPerRxn: 7.5, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalMboiUnits - 1650) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const e = computeHiChipEnrichQc({ validPairsTotal: 40000000, cisLongPairsGt20kb: 18000000, anchorFripPct: 28, minCisLongPct: 30 });
assert.equal(e.ok, true);
if (e.ok) assert.ok(Math.abs(e.cisLongPct - 45) < 1e-12);

const a = computeHiChipArtifactQc({ validPairs: 40000000, danglingEndPairs: 6000000, selfCirclePairs: 2000000, pcrDupPct: 18 });
assert.equal(a.ok, true);
if (a.ok) assert.ok(a.verdict.startsWith("PASS"));

assert.equal(computeHiChipArtifactQc({ validPairs: 0, danglingEndPairs: 0, selfCirclePairs: 0, pcrDupPct: 10 }).ok, false);
console.log("ok   hi-chip-loop-qc-calc tests passed");
