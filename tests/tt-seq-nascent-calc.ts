import assert from "node:assert/strict";
import { computeTtseq4suPulse, computeTtseqHalflifeRatio, computeTtseqSynthesisRate } from "../src/lib/tt-seq-nascent-calc";
assert.equal(computeTtseq4suPulse({ cultureMl: 10 }).ok, true);
assert.equal(computeTtseqSynthesisRate({ nascentReads: 500, pulseMin: 5, geneKb: 10 }).ok, true);
assert.equal(computeTtseqHalflifeRatio({ totalRpkm: 200, nascentRpkm: 50, pulseMin: 5 }).ok, true);
assert.equal(computeTtseqSynthesisRate({ nascentReads: 10, pulseMin: 0, geneKb: 1 }).ok, false);
console.log("ok   tt-seq-nascent-calc tests passed");
