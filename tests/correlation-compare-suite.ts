import assert from "node:assert/strict";
import {
  compareDependentCorrelations,
  compareIndependentCorrelations,
  correctAttenuation,
  parseStrictFinite,
} from "../src/stats/xy/correlation-compare-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("dependent Williams/Steiger detects difference, gives p=1 when equal, rejects non-PD", () => {
  const sig = compareDependentCorrelations({ r12: 0.8, r13: 0.5, r23: 0.6, n: 60 });
  assert.ok(sig.ok);
  assert.ok(sig.pWilliams < 0.001);
  assert.ok(sig.pSteiger < 0.001);
  assert.equal(sig.significant, true);

  const eq = compareDependentCorrelations({ r12: 0.6, r13: 0.6, r23: 0.4, n: 40 });
  assert.ok(eq.ok);
  assert.ok(Math.abs(eq.pWilliams - 1) < 1e-12);
  assert.ok(Math.abs(eq.pSteiger - 1) < 1e-12);

  assert.equal(compareDependentCorrelations({ r12: 0.9, r13: 0.9, r23: -0.9, n: 50 }).ok, false);
});

check("independent Fisher z and Zou CI bracket r1 - r2 and detect significant difference", () => {
  const res = compareIndependentCorrelations({ r1: 0.75, n1: 50, r2: 0.4, n2: 50 });
  assert.ok(res.ok);
  assert.ok(res.pValue < 0.01);
  assert.ok(res.ciLow < res.diff && res.diff < res.ciHigh);
  assert.ok(res.ciLow > 0);
  assert.equal(compareIndependentCorrelations({ r1: 1, n1: 20, r2: 0.5, n2: 20 }).ok, false);
});

check("attenuation correction yields exact 5/6 and flags exceedsUnity", () => {
  const res = correctAttenuation({ rObs: 0.6, relX: 0.64, relY: 0.81 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.rCorrected - 5 / 6) < 1e-12);
  assert.equal(res.exceedsUnity, false);

  const over = correctAttenuation({ rObs: 0.9, relX: 0.5, relY: 0.5 });
  assert.ok(over.ok);
  assert.equal(over.exceedsUnity, true);
  assert.equal(over.rClamped, 1);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(correctAttenuation({ rObs: 0.5, relX: 0, relY: 0.8 }).ok, false);
});

console.log(`correlation-compare-suite: ${passed} passed`);
