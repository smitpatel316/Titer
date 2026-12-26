/// <reference types="node" />
// Roadmap S2-13 unit tests: Lin's CCC, Bland-Altman LoA, proportional bias, refusals.
import { ok, strictEqual } from "node:assert/strict";
import { computeMethodAgreement } from "../src/stats/column/method-agreement";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("perfect agreement yields CCC = 1, bias = 0, and almost-perfect grade", () => {
  const ref = [10, 20, 30, 40, 50];
  const res = computeMethodAgreement(ref, ref);
  ok(!("error" in res));
  close(res.linsCcc, 1, 1e-12, "CCC");
  close(res.bias, 0, 1e-12, "bias");
  strictEqual(res.grade, "almost-perfect");
  strictEqual(res.proportionalBiasDetected, false);
});

check("constant +10 shift keeps r = 1 but lowers Cb and CCC", () => {
  const ref = [10, 20, 30, 40, 50];
  const cand = ref.map((v) => v + 10);
  const res = computeMethodAgreement(ref, cand);
  ok(!("error" in res));
  close(res.pearsonR, 1, 1e-12, "r");
  close(res.bias, 10, 1e-12, "bias");
  close(res.propBiasSlope, 0, 1e-12, "slope");
  ok(res.biasCorrectionCb < 1 && res.linsCcc < 1);
  strictEqual(res.proportionalBiasDetected, false);
});

check("proportional scaling detects significant proportional bias and refuses mismatched lengths", () => {
  const ref = [10, 20, 30, 40, 50];
  const cand = ref.map((v) => v * 1.3);
  const res = computeMethodAgreement(ref, cand);
  ok(!("error" in res));
  strictEqual(res.proportionalBiasDetected, true);
  ok(res.propBiasPValue < 0.001);

  ok("error" in computeMethodAgreement([1, 2, 3], [1, 2]));
  ok("error" in computeMethodAgreement([1, 2], [1, 2]));
});

check("sweep176 A8: CCC CI null (not NaN / zero-width) at r = 0 and n = 3", () => {
  const zeroR = computeMethodAgreement([1, 2, 3, 4], [2, 4, 1, 3]);
  ok(!("error" in zeroR));
  strictEqual(zeroR.pearsonR, 0);
  strictEqual(zeroR.linsCcc, 0);
  strictEqual(zeroR.linsCccCiLow, null);
  strictEqual(zeroR.linsCccCiHigh, null);
  const n3 = computeMethodAgreement([1, 2, 3], [1, 2, 4]);
  ok(!("error" in n3));
  strictEqual(n3.linsCccCiLow, null);
  strictEqual(n3.linsCccCiHigh, null);
});

console.log(`\n${checks}/${checks} checks passed.`);
