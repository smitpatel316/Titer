import assert from "node:assert/strict";
import { computeProseqBiotinNtp, computeProseqPauseEscape, computeProseqSpikeinNorm } from "../src/lib/pro-seq-runon-calc";

const mix = computeProseqBiotinNtp({ nReactions: 6 });
assert.equal(mix.ok, true);
assert.ok(Math.abs(mix.nroBufferUl - 330) < 1e-9);

const sp = computeProseqSpikeinNorm({ refSpikeReads: 100000, sampleSpikeReads: 80000 });
assert.equal(sp.ok, true);
assert.ok(Math.abs(sp.scaleFactor - 1.25) < 1e-9);

const pe = computeProseqPauseEscape({ pauseIndexTreated: 2, pauseIndexControl: 4 });
assert.equal(pe.ok, true);
assert.ok(Math.abs(pe.log2Fc + 1) < 1e-9);

assert.equal(computeProseqSpikeinNorm({ refSpikeReads: 10, sampleSpikeReads: 0 }).ok, false);
console.log("ok   pro-seq-runon-calc tests passed");
