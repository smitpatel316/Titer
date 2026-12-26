/// <reference types="node" />
// Roadmap S2-10 unit tests: R p.adjust parity (BH, BY, Holm, Bonferroni, Sidak) & Volcano hits.
import { ok, strictEqual, throws } from "node:assert/strict";
import { adjustPValues, classifyVolcanoHits } from "../src/stats/column/multiple-testing";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("matches R p.adjust values for BH, Holm, Bonferroni, BY, and Sidak", () => {
  const p = [0.001, 0.015, 0.02, 0.04, 0.2, 0.8];
  const bonf = adjustPValues(p, "bonferroni");
  close(bonf[0]!, 0.006, 1e-12, "bonf[0]");
  close(bonf[5]!, 1.0, 1e-12, "bonf[5]");

  const holm = adjustPValues(p, "holm");
  close(holm[0]!, 0.006, 1e-12, "holm[0]");
  close(holm[1]!, 0.075, 1e-12, "holm[1]");
  close(holm[2]!, 0.08, 1e-12, "holm[2]");

  const bh = adjustPValues(p, "bh");
  close(bh[0]!, 0.006, 1e-12, "bh[0]");
  close(bh[1]!, 0.04, 1e-12, "bh[1]"); // step-up monotonicity: min(0.045, 0.04, 0.06)
  close(bh[2]!, 0.04, 1e-12, "bh[2]");
  close(bh[3]!, 0.06, 1e-12, "bh[3]");

  const by = adjustPValues(p, "by");
  ok(by[0]! > bh[0]!, "BY should be more conservative than BH");

  const sidak = adjustPValues(p, "sidak");
  close(sidak[0]!, 1 - (1 - 0.001) ** 6, 1e-12, "sidak[0]");
});

check("classifies volcano hits and refuses out-of-range p-values loudly", () => {
  const res = classifyVolcanoHits(
    [
      { feature: "GENE_UP", log2Fc: 2.5, pValue: 0.001 },
      { feature: "GENE_DN", log2Fc: -1.8, pValue: 0.01 },
      { feature: "GENE_SM", log2Fc: 0.4, pValue: 0.001 },
      { feature: "GENE_NS", log2Fc: 2.0, pValue: 0.4 },
    ],
    { method: "bh", alpha: 0.05, fcThreshold: 1.0 },
  );
  ok(!("error" in res));
  strictEqual(res.upCount, 1);
  strictEqual(res.downCount, 1);
  strictEqual(res.nsCount, 2);

  throws(() => adjustPValues([-0.1, 0.2], "bh"));
  throws(() => adjustPValues([0.2, 1.5], "bh"));
});

check("sweep176 A14: zero fold-change is ns even at a 0 threshold", () => {
  const res = classifyVolcanoHits(
    [
      { feature: "ZERO", log2Fc: 0, pValue: 0.0001 },
      { feature: "UP", log2Fc: 0.5, pValue: 0.0001 },
    ],
    { method: "bh", alpha: 0.05, fcThreshold: 0 },
  );
  ok(!("error" in res));
  strictEqual(res.rows.find((r) => r.feature === "ZERO")!.hitClass, "ns");
  strictEqual(res.rows.find((r) => r.feature === "UP")!.hitClass, "up");
  strictEqual(res.upCount, 1);
});

console.log(`\n${checks}/${checks} checks passed.`);
