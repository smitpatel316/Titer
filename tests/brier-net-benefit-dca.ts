/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCalibrationRecalibration, parseCalibrationPairsText } from "../src/stats/column/brier-net-benefit-dca";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("Brier, IPA, recalibration slope/intercept, and ECE", () => {
  const pr = parseCalibrationPairsText("0.1,0\n0.2,0\n0.25,0\n0.3,1\n0.4,0\n0.55,1\n0.65,1\n0.7,0\n0.8,1\n0.9,1");
  assert.ok(pr.ok);
  const r = computeCalibrationRecalibration({ pairs: pr.pairs });
  assert.ok(r.ok && r.brier < r.brierNull && r.ipaPct > 0 && r.ece >= 0 && r.ece < 1 && r.calibSlope > 0);
});
c("guards short arrays and single-class outcomes", () => {
  assert.ok(!computeCalibrationRecalibration({ pairs: [{ prob: 0.5, outcome: 1 }] }).ok);
  assert.ok(!computeCalibrationRecalibration({ pairs: Array.from({ length: 10 }, () => ({ prob: 0.5, outcome: 1 as const })) }).ok);
});
console.log(`\n${p}/${p} checks passed.`);
