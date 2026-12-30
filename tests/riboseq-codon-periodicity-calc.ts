import assert from "node:assert/strict";
import { computeRiboseqFramePeriodicity, computeRiboseqPsiteCoverage, computeRiboseqTeRatio } from "../src/lib/riboseq-codon-periodicity-calc";

const fr = computeRiboseqFramePeriodicity({ frame0: 720, frame1: 150, frame2: 130 });
assert.equal(fr.ok, true);
assert.ok(Math.abs(fr.frame0Pct - 72) < 1e-9);
assert.equal(fr.qcStatus, "Pass (>=60%)");

const cov = computeRiboseqPsiteCoverage({ mappedReads: 12000, cdsLengthKb: 3 });
assert.equal(cov.ok, true);
assert.ok(Math.abs(cov.readsPerKb - 4000) < 1e-9);
assert.ok(Math.abs(cov.readsPerCodon - 12) < 1e-9);

const te = computeRiboseqTeRatio({ rpfRpkm: 40, rnaRpkm: 10 });
assert.equal(te.ok, true);
assert.ok(Math.abs(te.teRatio - 4) < 1e-9);
assert.ok(Math.abs(te.log2Te - 2) < 1e-9);

assert.equal(computeRiboseqFramePeriodicity({ frame0: 0, frame1: 0, frame2: 0 }).ok, false);
assert.equal(computeRiboseqTeRatio({ rpfRpkm: 10, rnaRpkm: 0 }).ok, false);
console.log("ok   riboseq-codon-periodicity-calc tests passed");
