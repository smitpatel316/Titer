import assert from "node:assert/strict";
import {
  computeRnaScopeHScore,
  computeRnaScopeNyquistZ,
  computeRnaScopeProbeMix,
  parseStrictFinite,
} from "../src/lib/rna-scope-smfish-calc";

assert.equal(parseStrictFinite("8"), 8);
assert.equal(parseStrictFinite(""), null);
const mix = computeRnaScopeProbeMix({ slides: 8 });
assert.ok(mix.ok && Math.abs(mix.totalUl - 880) < 1e-9 && Math.abs(mix.c2Ul - 17.6) < 1e-9);
const hs = computeRnaScopeHScore({ pctBin0: 10, pctBin1: 30, pctBin2: 40, pctBin3: 15, pctBin4: 5 });
assert.ok(hs.ok && Math.abs(hs.hScore - 175) < 1e-9);
const ny = computeRnaScopeNyquistZ({ wavelengthNm: 550, na: 1.4, ri: 1.515 });
assert.ok(ny.ok && ny.axialResNm > 850 && ny.nyquistStepNm > 369 && ny.nyquistStepNm < 370);
assert.ok(!computeRnaScopeProbeMix({ slides: 0 }).ok);
assert.ok(!computeRnaScopeHScore({ pctBin0: 10, pctBin1: 10, pctBin2: 10, pctBin3: 10, pctBin4: 10 }).ok);
assert.ok(!computeRnaScopeNyquistZ({ wavelengthNm: 550, na: 1.6, ri: 1.5 }).ok);
console.log("1/1 rna-scope-smfish-calc tests passed.");
