import assert from "node:assert/strict";
import { computePlacCisQc, computePlacDupQc, computePlacMix } from "../src/lib/plac-seq-loop-qc-calc";

const m = computePlacMix({ sampleCount: 4, cellsPerRxnMillions: 2, mboiUnitsPerRxn: 100, antibodyUgPerRxn: 5, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.totalMboiUnits - 440) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const c = computePlacCisQc({ validPairsTotal: 50000000, cisLongGt10kb: 24000000, transPairs: 6000000, anchorFripPct: 25 });
assert.equal(c.ok, true);
if (c.ok) {
  assert.ok(Math.abs(c.cisLongPct - 48) < 1e-12);
  assert.ok(Math.abs(c.cisLongToTransRatio - 4) < 1e-12);
}

const d = computePlacDupQc({ pcrDupPct: 22, danglingEndPct: 12, usableReadsMillions: 60, minUsableMillions: 40 });
assert.equal(d.ok, true);
if (d.ok) assert.ok(d.verdict.startsWith("PASS"));

assert.equal(computePlacCisQc({ validPairsTotal: 100, cisLongGt10kb: 80, transPairs: 30, anchorFripPct: 20 }).ok, false);
console.log("ok   plac-seq-loop-qc-calc tests passed");
