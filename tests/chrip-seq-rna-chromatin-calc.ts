import assert from "node:assert/strict";
import { computeChirpCrosslinkMix, computeChirpEvenOddQc, computeChirpProbeTiling } from "../src/lib/chrip-seq-rna-chromatin-calc";
assert.equal(computeChirpProbeTiling({ rnaLengthNt: 2000 }).ok, true);
const q = computeChirpEvenOddQc({ sharedPeaks: 60, evenPeaks: 100, oddPeaks: 100 });
assert.equal(q.ok && q.qcTier === "Strong Overlap", true);
assert.equal(computeChirpCrosslinkMix({ suspensionMl: 20 }).ok, true);
assert.equal(computeChirpEvenOddQc({ sharedPeaks: 120, evenPeaks: 100, oddPeaks: 100 }).ok, false);
console.log("ok   chrip-seq-rna-chromatin-calc tests passed");
