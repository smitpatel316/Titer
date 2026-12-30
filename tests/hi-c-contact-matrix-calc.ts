import assert from "node:assert/strict";
import {
  computeHicCisTransQc,
  computeHicMatrixBins,
  computeHicReadDepth,
  parseStrictFinite,
} from "../src/lib/hi-c-contact-matrix-calc";

assert.equal(parseStrictFinite("3000"), 3000);
assert.equal(parseStrictFinite(""), null);
const bins = computeHicMatrixBins({ genomeMb: 3000, binKb: 100 });
assert.ok(bins.ok && bins.binCount === 30000 && bins.upperPairs === (30000 * 30001) / 2);
const dep = computeHicReadDepth({ validPairsM: 500, binPairsM: 450 });
assert.ok(dep.ok && Math.abs(dep.avgPairsPerBinPair - 500 / 450) < 1e-9);
const qc = computeHicCisTransQc({ cisReads: 700000, transReads: 300000 });
assert.ok(qc.ok && Math.abs(qc.cisPct - 70) < 1e-9 && qc.passQc);
assert.ok(!computeHicMatrixBins({ genomeMb: 3000, binKb: 0 }).ok);
assert.ok(!computeHicCisTransQc({ cisReads: 10, transReads: 0 }).ok);
console.log("1/1 hi-c-contact-matrix-calc tests passed.");
