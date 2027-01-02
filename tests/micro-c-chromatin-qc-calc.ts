import assert from "node:assert/strict";
import { computeMicroCContactQc, computeMicroCDinucQc, computeMicroCMix } from "../src/lib/micro-c-chromatin-qc-calc";

const m = computeMicroCMix({ sampleCount: 4, cellsPerSampleMillions: 5, dsgFinalMm: 3, rxnVolMl: 1, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.dsgStock300MmUlTotal - 44) < 1e-12);
  assert.equal(m.tableData.columns.length, 3);
}

const c = computeMicroCContactQc({ cisLongReads: 45000000, cisShortReads: 35000000, transReads: 10000000, minCisLongPct: 40 });
assert.equal(c.ok, true);
if (c.ok) {
  assert.ok(Math.abs(c.cisLongPct - 50) < 1e-12);
  assert.ok(Math.abs(c.cisToTransRatio - 8) < 1e-12);
}

const d = computeMicroCDinucQc({ dinucleosomeBandPct: 35, pcrDuplicatePct: 15, maxDupPct: 30 });
assert.equal(d.ok, true);
if (d.ok) assert.ok(d.verdict.startsWith("PASS"));

assert.equal(computeMicroCContactQc({ cisLongReads: 100, cisShortReads: 100, transReads: 0, minCisLongPct: 40 }).ok, false);
console.log("ok   micro-c-chromatin-qc-calc tests passed");
