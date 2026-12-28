/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeDtaMetaAnalysis,
  parseDtaStudiesText,
} from "../src/stats/column/diagnostic-odds-bivariate";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("DTA meta-analysis pools Se, Sp, DOR, LR+/LR- and SROC Q*", () => {
  const parsed = parseDtaStudiesText(
    "Study,TP,FP,FN,TN\nAlpha,42,8,6,94\nBeta,35,10,5,80\nGamma,50,12,8,110\nDelta,28,4,4,64",
  );
  assert.ok(parsed.ok);
  const res = computeDtaMetaAnalysis({ studies: parsed.studies });
  assert.ok(res.ok);
  assert.equal(res.k, 4);
  assert.ok(res.pooledSe > 0.8 && res.pooledSe < 0.95);
  assert.ok(res.pooledSp > 0.85 && res.pooledSp < 0.96);
  assert.ok(res.pooledDor > 40);
  assert.ok(res.pooledLrPlus > 5 && res.pooledLrMinus < 0.25);
  assert.ok(res.qStar > 0.8 && res.qStar < 0.99);
});

check("zero-cell continuity correction and validation errors", () => {
  const zero = computeDtaMetaAnalysis({
    studies: [
      { tp: 20, fp: 0, fn: 2, tn: 30 },
      { tp: 18, fp: 2, fn: 3, tn: 28 },
    ],
  });
  assert.ok(zero.ok && Number.isFinite(zero.pooledDor));

  assert.ok(!computeDtaMetaAnalysis({ studies: [{ tp: 0, fp: 1, fn: 0, tn: 5 }, { tp: 2, fp: 1, fn: 1, tn: 4 }] }).ok);
  assert.ok(!parseDtaStudiesText("NaN,1,2,3\n4,5,6,7").ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
