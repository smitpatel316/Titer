import assert from "node:assert/strict";
import {
  computeRiboFootprintRnaseDigest,
  computeRiboSucroseGradientPrep,
  computeRiboTranslationEfficiency,
  parseStrictFinite,
} from "../src/lib/ribosome-profiling-rpkm-calc";

assert.equal(parseStrictFinite("120"), 120);
assert.equal(parseStrictFinite(""), null);
const te = computeRiboTranslationEfficiency({ rpfRpkm: 120, rnaRpkm: 40 });
assert.ok(te.ok && Math.abs(te.translationEfficiency - 3) < 1e-9);
const rn = computeRiboFootprintRnaseDigest({ rnaMassUg: 30, unitsPerUg: 0.5, stockUnitsPerUl: 100 });
assert.ok(rn.ok && Math.abs(rn.rnaseUnits - 15) < 1e-9 && Math.abs(rn.stockUl - 0.15) < 1e-9);
const sg = computeRiboSucroseGradientPrep({ targetPctWV: 30, totalVolMl: 50 });
assert.ok(sg.ok && sg.sucroseMassG === 15);
assert.ok(!computeRiboTranslationEfficiency({ rpfRpkm: 10, rnaRpkm: 0 }).ok);
assert.ok(!computeRiboSucroseGradientPrep({ targetPctWV: 80, totalVolMl: 50 }).ok);
console.log("1/1 ribosome-profiling-rpkm-calc tests passed.");
