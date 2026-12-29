import assert from "node:assert/strict";
import { computeFrip, parseFripText } from "../src/stats/column/atac-chip-frip";
const r = computeFrip({ samples: [
  { readsInPeaks: 8000000, totalReads: 20000000 },
  { readsInPeaks: 6000000, totalReads: 18000000 }] });
assert.ok(r.ok && Math.abs(r.minFrip - 1 / 3) < 1e-12 && r.totalUsable === 14000000);
const p = parseFripText("inPeaks,total\n8000000,20000000");
assert.ok(p.ok && p.samples.length === 1);
assert.ok(!computeFrip({ samples: [{ readsInPeaks: 30, totalReads: 20 }] }).ok);
console.log("1/1 atac-chip-frip tests passed.");
