/// <reference types="node" />
// Roadmap D4-2c unit tests: Zhang Z'-factor, SSMD, S/B, S/N, %CV, edge drift, and refusals.
import { ok, strictEqual } from "node:assert/strict";
import { computePlateQc } from "../src/lib/plate-qc";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (actual: number | null, expected: number, tol: number, label: string) => {
  ok(actual !== null && Math.abs(actual - expected) <= tol, `${label}: got ${actual}, expected ${expected}`);
};

check("computes exact Zhang Z'-factor, SSMD, S/B, S/N, and %CV on excellent assay", () => {
  // pos: mean=100, sample sd=2 (values 98, 102 -> ss=8, n-1=1 -> sd=sqrt(8)=2.828427)
  // Using [98, 100, 102]: mean=100, sd=2; neg [8, 10, 12]: mean=10, sd=2
  const res = computePlateQc({
    positiveControls: [98, 100, 102],
    negativeControls: [8, 10, 12],
  });
  ok(!("error" in res));
  // Z' = 1 - 3*(2 + 2)/(100 - 10) = 1 - 12/90 = 0.8666667
  close(res.zPrime, 1 - 12 / 90, 1e-10, "zPrime");
  // SSMD = 90 / sqrt(4 + 4)
  close(res.ssmd, 90 / Math.sqrt(8), 1e-10, "ssmd");
  close(res.signalToBackground, 10, 1e-10, "S/B");
  close(res.signalToNoise, 45, 1e-10, "S/N");
  close(res.cvPosPct, 2, 1e-10, "cvPosPct");
  close(res.cvNegPct, 20, 1e-10, "cvNegPct");
  strictEqual(res.grade, "excellent");
});

check("classifies marginal and unusable grade thresholds accurately", () => {
  const marginal = computePlateQc({
    positiveControls: [90, 100, 110], // sd=10
    negativeControls: [40, 50, 60], // sd=10; sep=50; Z'=1 - 60/50 = -0.2 -> wait use [0,10,20]
  });
  ok(!("error" in marginal));
  strictEqual(marginal.grade, "unusable");

  const marg2 = computePlateQc({
    positiveControls: [90, 100, 110], // sd=10
    negativeControls: [15, 25, 35], // sd=10; sep=75; Z'=1 - 60/75 = 0.2
  });
  ok(!("error" in marg2));
  close(marg2.zPrime, 0.2, 1e-10, "marginal zPrime");
  strictEqual(marg2.grade, "marginal");
});

check("flags edge-effect drift > 10% and refuses insufficient or zero-separation controls", () => {
  const drift = computePlateQc({
    positiveControls: [99, 100, 101],
    negativeControls: [9, 10, 11],
    edgeValues: [80, 82],
    interiorValues: [100, 100],
  });
  ok(!("error" in drift));
  close(drift.edgeDriftPct, 19, 1e-10, "edgeDriftPct");
  ok(drift.warnings.some((w) => w.includes("Edge-effect")));

  ok("error" in computePlateQc({ positiveControls: [100], negativeControls: [10, 12] }));
  ok("error" in computePlateQc({ positiveControls: [50, 50], negativeControls: [50, 50] }));
});


check("sweep-176 B9: dropped non-finite controls and edge values warn loudly", () => {
  const res = computePlateQc({
    positiveControls: [100, 102, NaN],
    negativeControls: [8, 10, 12, Infinity],
    edgeValues: [80, NaN],
    interiorValues: [100, 100],
  });
  ok(!("error" in res));
  if ("error" in res) return;
  strictEqual(res.nPos, 2);
  strictEqual(res.nNeg, 3);
  ok(res.warnings.some((w) => w.includes("Dropped 1") && w.includes("positive-control")));
  ok(res.warnings.some((w) => w.includes("Dropped 1") && w.includes("negative-control")));
  ok(res.warnings.some((w) => w.includes("Dropped 1") && w.includes("edge-well")));
});

console.log(`\n${checks}/${checks} checks passed.`);
