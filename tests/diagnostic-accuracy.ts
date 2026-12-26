/// <reference types="node" />
// Roadmap S2-9 unit tests: Diagnostic 2x2 accuracy, Wilson CIs, Bayes prevalence adjustment.
import { ok, strictEqual } from "node:assert/strict";
import { computeDiagnosticAccuracy } from "../src/stats/contingency/diagnostic-accuracy";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact Sens/Spec/PPV/NPV/LR+/LR-/Youden J/F1 on classic 2x2 benchmark", () => {
  const res = computeDiagnosticAccuracy({ tp: 85, fn: 15, fp: 10, tn: 90 }, { prevalence: 0.5 });
  ok(!("error" in res));
  close(res.sensitivity.value!, 0.85, 1e-12, "sens");
  close(res.specificity.value!, 0.90, 1e-12, "spec");
  close(res.youdenJ, 0.75, 1e-12, "youdenJ");
  close(res.lrPositive.value!, 8.5, 1e-12, "LR+");
  close(res.lrNegative.value!, 0.15 / 0.90, 1e-12, "LR-");
  close(res.adjustedPpv!, 85 / 95, 1e-12, "PPV");
  close(res.adjustedNpv!, 90 / 105, 1e-12, "NPV");
  ok(res.sensitivity.ciLow! < 0.85 && res.sensitivity.ciHigh! > 0.85);
});

check("Bayes PPV drops sharply at 5% prevalence and zero FP handled gracefully", () => {
  const lowPrev = computeDiagnosticAccuracy({ tp: 85, fn: 15, fp: 10, tn: 90 }, { prevalence: 0.05 });
  ok(!("error" in lowPrev));
  ok(lowPrev.adjustedPpv! < 0.35, `expected low PPV, got ${lowPrev.adjustedPpv}`);
  ok(lowPrev.adjustedNpv! > 0.99, `expected high NPV, got ${lowPrev.adjustedNpv}`);

  const zeroFp = computeDiagnosticAccuracy({ tp: 20, fn: 5, fp: 0, tn: 30 });
  ok(!("error" in zeroFp));
  strictEqual(zeroFp.lrPositive.value, null);
  strictEqual(zeroFp.dor.value, null);
});

check("refuses negative, fractional, or empty row counts loudly", () => {
  ok("error" in computeDiagnosticAccuracy({ tp: -1, fp: 2, fn: 3, tn: 4 }));
  ok("error" in computeDiagnosticAccuracy({ tp: 1.5, fp: 2, fn: 3, tn: 4 }));
  ok("error" in computeDiagnosticAccuracy({ tp: 0, fp: 2, fn: 0, tn: 4 }));
});

check("sweep176 A5: undefined PPV/NPV are null, not 0%", () => {
  const res = computeDiagnosticAccuracy({ tp: 0, fn: 5, fp: 0, tn: 30 });
  ok(!("error" in res));
  strictEqual(res.sensitivity.value, 0);
  strictEqual(res.specificity.value, 1);
  strictEqual(res.ppv.value, null);
  strictEqual(res.ppv.ciLow, null);
  strictEqual(res.adjustedPpv, null);
  ok(res.adjustedNpv !== null && res.adjustedNpv > 0);
  // Mirror: sens 1, spec 0 -> adjusted NPV undefined.
  const mirror = computeDiagnosticAccuracy({ tp: 5, fn: 0, fp: 30, tn: 0 });
  ok(!("error" in mirror));
  strictEqual(mirror.npv.value, null);
  strictEqual(mirror.adjustedNpv, null);
});

console.log(`\n${checks}/${checks} checks passed.`);
