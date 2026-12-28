/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMetaHksjPrediction, parseMetaStudiesText } from "../src/stats/column/meta-hksj-prediction";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("HKSJ meta-analysis (Paule-Mandel & DL) yields wider CI than naive RE and finite 95% PI", () => {
  const p = parseMetaStudiesText("study,effect,se\nS1,0.2,0.1\nS2,0.5,0.12\nS3,0.35,0.11\nS4,0.6,0.15\nS5,0.1,0.13");
  assert.ok(p.ok);
  const pm = computeMetaHksjPrediction({ studies: p.studies, estimator: "paule-mandel" });
  const dl = computeMetaHksjPrediction({ studies: p.studies, estimator: "dl" });
  assert.ok(pm.ok && dl.ok);
  assert.ok(pm.hksjHi - pm.hksjLo > pm.dlHi - pm.dlLo);
  assert.ok(pm.piLo !== null && pm.piHi !== null && pm.piLo < pm.hksjLo && pm.piHi > pm.hksjHi);
  assert.ok(pm.tau2 > 0 && pm.i2 > 0);
});

check("Rejects unknown estimator and NaN study name", () => {
  const badEst = computeMetaHksjPrediction({ studies: [{ study: "A", effect: 1, se: 0.2 }, { study: "B", effect: 2, se: 0.2 }], estimator: "bad" });
  assert.ok(!badEst.ok && badEst.error.includes("estimator must be one of"));
  assert.equal(parseMetaStudiesText("NaN,0.2,0.1\nS2,0.5,0.1").ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
