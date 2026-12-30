import assert from "node:assert/strict";
import {
  computePe3NickDistance,
  computePegRnaPbsRttTm,
  computePrimePlasmidRatio,
  parseStrictFinite,
} from "../src/lib/crispr-prime-peg-rna-calc";

assert.equal(parseStrictFinite("13"), 13);
assert.equal(parseStrictFinite(""), null);
const tm = computePegRnaPbsRttTm({ pbsLen: 13, pbsGcPct: 50, rttLen: 16 });
assert.ok(tm.ok && tm.extensionLen === 29 && Math.abs(tm.pbsTmC - 39) < 1e-9);
const nk = computePe3NickDistance({ pegrnaCutPos: 100, nickCutPos: 160 });
assert.ok(nk.ok && nk.distanceBp === 60 && nk.optimalWindow);
const mix = computePrimePlasmidRatio({ peMaxNg: 750, pegrnaNg: 250, nickNg: 83 });
assert.ok(mix.ok && mix.totalDnaNg === 1083 && Math.abs(mix.peToPegRatio - 3) < 1e-9);
assert.ok(!computePegRnaPbsRttTm({ pbsLen: 4, pbsGcPct: 50, rttLen: 16 }).ok);
assert.ok(!computePrimePlasmidRatio({ peMaxNg: 0, pegrnaNg: 250, nickNg: 83 }).ok);
console.log("1/1 crispr-prime-peg-rna-calc tests passed.");
