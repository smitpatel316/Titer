import assert from "node:assert/strict";
import {
  computeScMultipletRate,
  computeScSequencingReadsBudget,
  computeScTargetLoadCells,
  parseStrictFinite,
} from "../src/lib/single-cell-multiplet-poisson-calc";

assert.equal(parseStrictFinite("10000"), 10000);
assert.equal(parseStrictFinite(""), null);
const m = computeScMultipletRate({ cellsLoaded: 10000, nDroplets: 100000 });
assert.ok(m.ok && Math.abs(m.lambda - 0.1) < 1e-9 && m.multipletRatePct > 4.8 && m.multipletRatePct < 5.0);
const ld = computeScTargetLoadCells({ targetRecovered: 6000, captureEfficiency: 0.6, stockConcPerUl: 1000 });
assert.ok(ld.ok && Math.abs(ld.cellsToLoad - 10000) < 1e-6 && Math.abs(ld.stockVolUl - 10) < 1e-6);
const b = computeScSequencingReadsBudget({ nCells: 6000, readsPerCell: 30000, laneReadsM: 400 });
assert.ok(b.ok && Math.abs(b.totalReadsM - 180) < 1e-9);
assert.ok(!computeScMultipletRate({ cellsLoaded: 0 }).ok);
assert.ok(!computeScTargetLoadCells({ targetRecovered: 6000, captureEfficiency: 1.5, stockConcPerUl: 1000 }).ok);
console.log("1/1 single-cell-multiplet-poisson-calc tests passed.");
