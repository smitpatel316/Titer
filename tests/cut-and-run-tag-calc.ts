import assert from "node:assert/strict";
import {
  computeCutRunLibraryNm,
  computeCutRunReactionMix,
  computeCutRunSpikeInScale,
  parseStrictFinite,
} from "../src/lib/cut-and-run-tag-calc";

assert.equal(parseStrictFinite("8"), 8);
assert.equal(parseStrictFinite(" "), null);
const mix = computeCutRunReactionMix({ samples: 8 });
assert.ok(mix.ok && Math.abs(mix.effectiveSamples - 8.8) < 1e-9 && Math.abs(mix.totalBeadsUl - 88) < 1e-9);
const spk = computeCutRunSpikeInScale({ spikeInReads: 20000, totalReads: 2000000 });
assert.ok(spk.ok && Math.abs(spk.scaleFactor - 0.5) < 1e-9 && Math.abs(spk.spikePct - 1) < 1e-9);
const lib = computeCutRunLibraryNm({ concNgUl: 15, avgFragBp: 300 });
assert.ok(lib.ok && Math.abs(lib.molarityNm - (15 * 1e6) / (660 * 300)) < 1e-9);
assert.ok(!computeCutRunReactionMix({ samples: 0 }).ok);
assert.ok(!computeCutRunSpikeInScale({ spikeInReads: 0, totalReads: 1000 }).ok);
assert.ok(!computeCutRunLibraryNm({ concNgUl: 15, avgFragBp: 0 }).ok);
console.log("1/1 cut-and-run-tag-calc tests passed.");
