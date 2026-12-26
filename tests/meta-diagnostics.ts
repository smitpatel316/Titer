/// <reference types="node" />
// Roadmap S2-5b unit tests: Leave-One-Out, Baujat influence, Fail-Safe N, and refusals.
import { ok, strictEqual } from "node:assert/strict";
import type { MetaStudy } from "../src/stats/column/meta-analysis";
import { computeMetaDiagnostics } from "../src/stats/column/meta-diagnostics";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const STUDIES_WITH_OUTLIER: MetaStudy[] = [
  { name: "Trial A", effect: 0.40, se: 0.12 },
  { name: "Trial B", effect: 0.42, se: 0.11 },
  { name: "Trial C", effect: 0.38, se: 0.13 },
  { name: "Trial D", effect: 0.41, se: 0.12 },
  { name: "Outlier E", effect: 1.85, se: 0.10 },
];

check("identifies outlier study as most influential and dropping it reduces I²", () => {
  const res = computeMetaDiagnostics(STUDIES_WITH_OUTLIER, "reml", { targetEffect: 0.1 });
  ok(!("error" in res));
  strictEqual(res.leaveOneOut.length, 5);
  strictEqual(res.baujat.length, 5);
  strictEqual(res.mostInfluentialStudy, "Outlier E");

  const droppedOutlier = res.leaveOneOut.find((r) => r.omittedStudy === "Outlier E")!;
  ok(droppedOutlier.i2 < res.base.i2, `expected I² to drop (${droppedOutlier.i2} vs ${res.base.i2})`);
  ok(res.failSafeN.rosenthalN > 0);
  strictEqual(res.failSafeN.rosenthalThreshold, 5 * 5 + 10);
  ok(res.failSafeN.orwinN !== null && res.failSafeN.orwinN > 0);
});

check("refuses fewer than 3 valid studies loudly", () => {
  const res = computeMetaDiagnostics([
    { name: "A", effect: 0.5, se: 0.1 },
    { name: "B", effect: 0.6, se: 0.1 },
  ]);
  ok("error" in res);
});

check("sweep176 A2/A3: Baujat centred on fixed-effects (sums to Q), Rosenthal one-tailed", () => {
  const res = computeMetaDiagnostics(STUDIES_WITH_OUTLIER, "reml");
  ok(!("error" in res));
  const sumQ = res.baujat.reduce((a, b) => a + b.qContribution, 0);
  ok(Math.abs(sumQ - res.base.q) < 1e-9, `Baujat sum ${sumQ} vs Q ${res.base.q}`);
  const outlier = res.baujat.find((b) => b.study === "Outlier E")!;
  ok(Math.abs(outlier.qContribution - 113.65) < 0.01, `outlier Q ${outlier.qContribution}`);
  // (31.991 / 1.645)^2 - 5 = 373.3 -> 374, not the two-sided 262.
  strictEqual(res.failSafeN.rosenthalN, 374);
});

console.log(`\n${checks}/${checks} checks passed.`);
