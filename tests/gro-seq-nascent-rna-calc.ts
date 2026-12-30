import assert from "node:assert/strict";
import { computeGroAntisenseRatio, computeGroPausingIndex, computeGroRunonRxn } from "../src/lib/gro-seq-nascent-rna-calc";

const p = computeGroPausingIndex({ promoterRpkm: 18, bodyRpkm: 4 });
assert.equal(p.ok, true);
assert.ok(Math.abs(p.pausingIndex - 4.5) < 1e-9);
assert.equal(p.pausedTier, "Strongly Paused (>=4)");

const rxn = computeGroRunonRxn({ nReactions: 8 });
assert.equal(rxn.ok, true);
assert.ok(Math.abs(rxn.nroBufferUl - 440) < 1e-9);

const as = computeGroAntisenseRatio({ senseCounts: 500, antisenseCounts: 125 });
assert.equal(as.ok, true);
assert.ok(Math.abs(as.senseAntisenseRatio - 4) < 1e-9);

assert.equal(computeGroPausingIndex({ promoterRpkm: 5, bodyRpkm: 0 }).ok, false);
console.log("ok   gro-seq-nascent-rna-calc tests passed");
