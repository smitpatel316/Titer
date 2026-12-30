import assert from "node:assert/strict";
import {
  computeAiryPinholeUm,
  computeMandersOverlap,
  computeNyquistPixelNm,
} from "../src/lib/immunofluorescence-coloc-calc";

const ap = computeAiryPinholeUm({ wavelengthEmNm: 520, na: 1.4, magnification: 63, airyUnits: 1 });
assert.ok(ap.ok && ap.airyDiameterObjectNm > 450 && ap.pinholeBackProjectedUm > 25);

const ny = computeNyquistPixelNm({ wavelengthEmNm: 520, na: 1.4, oversampling: 2.3 });
assert.ok(ny.ok && ny.nyquistPixelNm > 95 && ny.nyquistPixelNm < 105);

const mo = computeMandersOverlap({ sumCh1Coloc: 80, sumCh1Total: 100, sumCh2Coloc: 60, sumCh2Total: 120 });
assert.ok(mo.ok && Math.abs(mo.m1 - 0.8) < 1e-6 && Math.abs(mo.m2 - 0.5) < 1e-6);
console.log("1/1 immunofluorescence-coloc-calc tests passed.");
