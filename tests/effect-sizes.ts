/// <reference types="node" />
// Roadmap S2-16 unit tests: Cohen's d, Hedges' g, Glass's Δ, CLES, Chinn OR, NNT.
import { ok, strictEqual } from "node:assert/strict";
import {
  computeNntFromRates,
  computeTwoGroupEffectSizes,
} from "../src/stats/column/effect-sizes";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact Cohen's d, Hedges' g < d, CLES, Glass's Δ, and Large grade", () => {
  const res = computeTwoGroupEffectSizes({
    n1: 20,
    mean1: 12,
    sd1: 2,
    n2: 20,
    mean2: 10,
    sd2: 2,
  });
  ok(!("error" in res));
  close(res.cohensD, 1.0, 1e-12, "d");
  ok(res.hedgesG < res.cohensD && res.hedgesG > 0.95);
  close(res.glassDelta!, 1.0, 1e-12, "Glass Δ");
  close(res.clesPct, 76.02499, 1e-3, "CLES");
  strictEqual(res.magnitude, "large");
});

check("zero difference gives d=0, CLES=50%, OR=1.0, and NNT(0.3, 0.2)=10", () => {
  const zero = computeTwoGroupEffectSizes({
    n1: 10,
    mean1: 5,
    sd1: 2,
    n2: 10,
    mean2: 5,
    sd2: 2,
  });
  ok(!("error" in zero));
  close(zero.cohensD, 0, 1e-12, "d=0");
  close(zero.clesPct, 50, 1e-12, "CLES=50");
  close(zero.approxOddsRatio, 1, 1e-12, "OR=1");
  strictEqual(zero.magnitude, "negligible");

  const nnt = computeNntFromRates(0.3, 0.2);
  ok(!("error" in nnt));
  strictEqual(nnt.label, "NNT");
  close(nnt.arr, 0.1, 1e-12, "ARR");
  close(nnt.nnt!, 10, 1e-12, "NNT");
});

check("refuses n < 2, negative SD, and zero pooled SD loudly", () => {
  ok("error" in computeTwoGroupEffectSizes({ n1: 1, mean1: 2, sd1: 1, n2: 5, mean2: 3, sd2: 1 }));
  ok("error" in computeTwoGroupEffectSizes({ n1: 5, mean1: 2, sd1: -1, n2: 5, mean2: 3, sd2: 1 }));
  ok("error" in computeTwoGroupEffectSizes({ n1: 5, mean1: 2, sd1: 0, n2: 5, mean2: 3, sd2: 0 }));
});

console.log(`\n${checks}/${checks} checks passed.`);
