/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBootstrapBcaRatio, parseTwoGroupRatioText } from "../src/stats/column/bootstrap-bca-ratio";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("BCa bootstrap ratio is deterministic, exact mean ratio, covers 2.0", () => {
  const p = parseTwoGroupRatioText("Control: 10, 12, 9, 11, 10, 13\nTreated: 20, 24, 18, 22, 20, 26");
  assert.ok(p.ok);
  const r1 = computeBootstrapBcaRatio({ control: p.control, treated: p.treated, stat: "mean-ratio", seed: 123, nBoot: 1000 });
  const r2 = computeBootstrapBcaRatio({ control: p.control, treated: p.treated, stat: "mean-ratio", seed: 123, nBoot: 1000 });
  assert.ok(r1.ok && r2.ok);
  assert.ok(Math.abs(r1.thetaHat - 2.0) < 1e-12);
  assert.equal(r1.bcaLo, r2.bcaLo);
  assert.equal(r1.bcaHi, r2.bcaHi);
  assert.ok(r1.bcaLo < 2.0 && 2.0 < r1.bcaHi);
  assert.ok(r1.fiellerLo !== null && r1.fiellerHi !== null && r1.fiellerLo < 2.0 && 2.0 < r1.fiellerHi);
});

check("GMR positive guard and unknown stat fails loudly", () => {
  const badStat = computeBootstrapBcaRatio({ control: [1, 2, 3], treated: [2, 4, 6], stat: "bogus" });
  assert.ok(!badStat.ok && badStat.error.includes("stat must be one of"));
  const badGmr = computeBootstrapBcaRatio({ control: [0, 2, 3], treated: [2, 4, 6], stat: "gmr" });
  assert.equal(badGmr.ok, false);
  const gmr = computeBootstrapBcaRatio({ control: [1, 2, 4], treated: [2, 4, 8], stat: "gmr", nBoot: 500 });
  assert.ok(gmr.ok && Math.abs(gmr.thetaHat - 2.0) < 1e-12);
});

console.log(`\n${passed}/${passed} checks passed.`);
