import assert from "node:assert/strict";
import { computeMerfishCodebook, computeMerfishImaging, computeMerfishStorage } from "../src/lib/merfish-seqfish-panel-calc";

const cb = computeMerfishCodebook({ nBits: 16, targetGenes: 50 });
assert.equal(cb.ok, true);
assert.equal(cb.rawWords, 1820);
assert.equal(cb.mhd4Bound, 72);

const img = computeMerfishImaging({ nRounds: 8, nChannels: 2, nFovs: 100, nZPlanes: 7, secPerPlane: 0.2 });
assert.equal(img.ok, true);
assert.equal(img.totalFrames, 11200);
assert.ok(Math.abs(img.totalMinutes - 37.333333) < 1e-3);

const stor = computeMerfishStorage({ totalFrames: 11200, widthPx: 2048, heightPx: 2048 });
assert.equal(stor.ok, true);
assert.ok(stor.rawGib > 80 && stor.gzipGib < stor.rawGib);

assert.equal(computeMerfishCodebook({ nBits: 4, targetGenes: 10 }).ok, false);
assert.equal(computeMerfishStorage({ totalFrames: 10, widthPx: 100, heightPx: 100, bytesPerPx: 3 }).ok, false);
console.log("ok   merfish-seqfish-panel-calc tests passed");
