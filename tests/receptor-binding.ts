/// <reference types="node" />
// Roadmap S2-14 unit tests: Cheng-Prusoff Ki/pKi & Schild pA2 regression.
import { ok, strictEqual } from "node:assert/strict";
import {
  computeChengPrusoff,
  computeSchildRegression,
} from "../src/stats/xy/receptor-binding-summary";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact Cheng-Prusoff Ki, pKi, and shift factor", () => {
  const res = computeChengPrusoff({ ic50M: 100e-9, ligandConcM: 10e-9, kdM: 10e-9 });
  ok(!("error" in res));
  close(res.shiftFactor, 2, 1e-12, "shift");
  close(res.kiM, 50e-9, 1e-18, "Ki");
  close(res.pKi, -Math.log10(50e-9), 1e-12, "pKi");
});

check("Schild regression recovers exact pA2=8.0, Kb=10nM, slope=1.0", () => {
  const kb = 10e-9;
  const pts = [10e-9, 30e-9, 100e-9, 300e-9].map((b) => ({
    antagonistConcM: b,
    doseRatio: 1 + b / kb,
  }));
  const res = computeSchildRegression(pts);
  ok(!("error" in res));
  close(res.slope, 1, 1e-10, "slope");
  close(res.pA2, 8, 1e-10, "pA2");
  close(res.kbM, kb, 1e-18, "Kb");
  strictEqual(res.competitiveConsistent, true);
});

check("detects non-unit Schild slope and refuses DR <= 1 or non-positive IC50", () => {
  const dev = computeSchildRegression([
    { antagonistConcM: 10e-9, doseRatio: 2.0 },
    { antagonistConcM: 100e-9, doseRatio: 4.16227766 },
    { antagonistConcM: 1000e-9, doseRatio: 11.0 },
  ]);
  ok(!("error" in dev));
  strictEqual(dev.competitiveConsistent, false);

  ok("error" in computeChengPrusoff({ ic50M: 0, ligandConcM: 10e-9, kdM: 10e-9 }));
  ok("error" in computeSchildRegression([
    { antagonistConcM: 10e-9, doseRatio: 1.0 },
    { antagonistConcM: 30e-9, doseRatio: 2.0 },
    { antagonistConcM: 100e-9, doseRatio: 5.0 },
  ]));
});

console.log(`\n${checks}/${checks} checks passed.`);
