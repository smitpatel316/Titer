import assert from "node:assert/strict";
import {
  computeClipIpEnrichment,
  computeClipRnaseDilution,
  computeClipUvFluence,
  parseStrictFinite,
} from "../src/lib/clip-seq-crosslink-calc";

assert.equal(parseStrictFinite("100"), 100);
assert.equal(parseStrictFinite(""), null);
const rn = computeClipRnaseDilution({ stockUnitsPerUl: 100, targetUnitsPerUl: 0.5 });
assert.ok(rn.ok && Math.abs(rn.dilutionFactor - 200) < 1e-9 && Math.abs(rn.stockVolUl - 0.25) < 1e-9);
const uv = computeClipUvFluence({ targetMjCm2: 400, irradianceMwCm2: 4.0 });
assert.ok(uv.ok && Math.abs(uv.exposureSec - 100) < 1e-9);
const ip = computeClipIpEnrichment({ ipCpm: 400, inputCpm: 50 });
assert.ok(ip.ok && Math.abs(ip.foldEnrichment - 8) < 1e-9 && Math.abs(ip.log2Fold - 3) < 1e-9);
assert.ok(!computeClipRnaseDilution({ stockUnitsPerUl: 10, targetUnitsPerUl: 20 }).ok);
assert.ok(!computeClipUvFluence({ targetMjCm2: 400, irradianceMwCm2: 0 }).ok);
assert.ok(!computeClipIpEnrichment({ ipCpm: 0, inputCpm: 50 }).ok);
console.log("1/1 clip-seq-crosslink-calc tests passed.");
