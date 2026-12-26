/// <reference types="node" />
// Roadmap S2-19 unit tests: RR, OR, RD, NNH, exact Fisher, Haldane-Anscombe, refusals.
import { ok, strictEqual } from "node:assert/strict";
import { computeContingencyRiskMetrics } from "../src/stats/contingency/risk-ratios";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number | null, b: number, tol: number, label: string) => {
  ok(a !== null && Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact RR=2.0, OR=2.667, RD=0.20, NNH=5.0", () => {
  const res = computeContingencyRiskMetrics({
    exposedEvent: 40,
    exposedNoEvent: 60,
    unexposedEvent: 20,
    unexposedNoEvent: 80,
  });
  ok(!("error" in res));
  close(res.relativeRisk.value, 2.0, 1e-12, "RR");
  close(res.oddsRatio.value, (40 * 80) / (60 * 20), 1e-12, "OR");
  close(res.riskDifference.value, 0.2, 1e-12, "RD");
  strictEqual(res.nnt.label, "NNH");
  close(res.nnt.value, 5.0, 1e-12, "NNH");
  ok(res.fisherExactPValue < 0.005);
});

check("exact Fisher matches classic lady-tasting-tea (2/70) and Haldane-Anscombe corrects zero cell", () => {
  const tea = computeContingencyRiskMetrics(
    { exposedEvent: 4, exposedNoEvent: 0, unexposedEvent: 0, unexposedNoEvent: 4 },
    { continuityCorrection: true },
  );
  ok(!("error" in tea));
  close(tea.fisherExactPValue, 2 / 70, 1e-10, "Fisher P");
  strictEqual(tea.continuityCorrected, true);
  ok(tea.oddsRatio.value !== null && Number.isFinite(tea.oddsRatio.value));
});

check("refuses negative counts and empty row totals loudly", () => {
  ok("error" in computeContingencyRiskMetrics({ exposedEvent: -1, exposedNoEvent: 5, unexposedEvent: 2, unexposedNoEvent: 5 }));
  ok("error" in computeContingencyRiskMetrics({ exposedEvent: 0, exposedNoEvent: 0, unexposedEvent: 2, unexposedNoEvent: 5 }));
});

console.log(`\n${checks}/${checks} checks passed.`);
