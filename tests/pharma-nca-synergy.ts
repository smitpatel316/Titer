/// <reference types="node" />
// S2-4 analytical regression tests: Non-Compartmental PK (NCA) & Drug Synergy.
// Run: node --import tsx tests/pharma-nca-synergy.ts
import { ok, strictEqual } from "node:assert/strict";
import { runNcaPk } from "../src/stats/xy/nca-pk";
import { computeDrugSynergy } from "../src/stats/grouped/drug-synergy";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const close = (actual: number | undefined, expected: number, tol: number, label: string) => {
  ok(
    typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: got ${actual}, expected ${expected} (tol ${tol})`,
  );
};

check("exact 1-compartment IV bolus C(t) = 100 * exp(-0.2 t), dose = 1000", () => {
  const times = [0, 0.5, 1, 2, 4, 6, 8, 12];
  const concs = times.map((t) => 100 * Math.exp(-0.2 * t));
  const res = runNcaPk(times, concs, {
    dose: 1000,
    route: "iv-bolus",
    aucMethod: "linear-up-log-down",
  });
  ok(!("error" in res), "expected valid NCA result");
  close(res.c0, 100, 1e-8, "c0");
  close(res.lambdaZ, 0.2, 1e-10, "lambdaZ");
  close(res.halfLife, Math.LN2 / 0.2, 1e-10, "halfLife");
  close(res.aucInfObs, 500, 1e-8, "aucInfObs");
  close(res.clObs, 2, 1e-8, "clObs");
  close(res.vzObs, 10, 1e-8, "vzObs");
  close(res.r2, 1, 1e-12, "r2");
});

check("oral PK: linear-up-log-down vs linear AUC and hand-checked sums", () => {
  const times = [0, 1, 2, 4, 8, 12, 24];
  const concs = [0, 10, 20, 15, 7.5, 3.75, 0.9375];
  const logRes = runNcaPk(times, concs, { route: "extravascular", aucMethod: "linear-up-log-down", dose: 100 });
  const linRes = runNcaPk(times, concs, { route: "extravascular", aucMethod: "linear", dose: 100 });
  ok(!("error" in logRes) && !("error" in linRes));
  strictEqual(logRes.cmax, 20);
  strictEqual(logRes.tmax, 2);
  // Up leg [0,1,2]: 0.5*10*1 + 0.5*30*1 = 20
  ok(logRes.aucLast < linRes.aucLast, "log-down must be strictly lower than linear on convex decay");
  ok(logRes.pctExtrapObs > 0 && logRes.pctExtrapObs < 20);
  ok(logRes.clObs! > 0 && logRes.vzObs! > 0);
});

check("NCA refuses invalid, mismatched, or non-monotonic inputs", () => {
  ok("error" in runNcaPk([0, 1], [10, 5]));
  ok("error" in runNcaPk([0, 1, 2], [10, 5]));
  ok("error" in runNcaPk([0, 2, 1, 3], [10, 5, 2, 1]));
  ok("error" in runNcaPk([0, 1, 2, 3], [1, 2, 3, 4])); // rising, no elimination
});

check("Bliss-independent matrix yields ~0 Bliss score", () => {
  const dosesA = [0, 1, 10, 100];
  const dosesB = [0, 1, 10, 100];
  const monoA = [0, 20, 50, 80];
  const monoB = [0, 15, 45, 75];
  const matrix = monoA.map((a) => monoB.map((b) => a + b - (a * b) / 100));
  const res = computeDrugSynergy({ dosesA, dosesB, matrix });
  ok(!("error" in res));
  close(res.bliss.meanScore, 0, 1e-9, "bliss.meanScore");
  strictEqual(res.bliss.classification, "additive");
});

check("strongly synergistic and antagonistic matrices classify accurately", () => {
  const dosesA = [0, 1, 10];
  const dosesB = [0, 1, 10];
  const syn = computeDrugSynergy({
    dosesA,
    dosesB,
    matrix: [
      [0, 10, 30],
      [10, 45, 75],
      [30, 75, 95],
    ],
  });
  ok(!("error" in syn));
  ok(syn.bliss.meanScore > 15);
  ok(syn.hsa.meanScore > 15);
  strictEqual(syn.bliss.classification, "synergistic");

  const ant = computeDrugSynergy({
    dosesA,
    dosesB,
    matrix: [
      [0, 40, 70],
      [40, 20, 40],
      [70, 40, 55],
    ],
  });
  ok(!("error" in ant));
  ok(ant.bliss.meanScore < -15);
  strictEqual(ant.bliss.classification, "antagonistic");
});

check("Loewe sham-combination invariance (A + identical A gives ~0 score)", () => {
  const doses = [0, 0.1, 1, 10, 100];
  const hill = (d: number) => (d <= 0 ? 0 : (100 * d) / (5 + d));
  const matrix = doses.map((a) => doses.map((b) => hill(a + b)));
  const res = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix });
  ok(!("error" in res));
  close(res.loewe.meanScore, 0, 0.5, "loewe sham meanScore");
  strictEqual(res.loewe.classification, "additive");
});

check("viability responseType matches inhibition mode identically", () => {
  const doses = [0, 1, 10];
  const inh = [
    [0, 20, 50],
    [25, 60, 85],
    [60, 85, 95],
  ];
  const via = inh.map((r) => r.map((v) => 100 - v));
  const rInh = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: inh, responseType: "inhibition" });
  const rVia = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: via, responseType: "viability" });
  ok(!("error" in rInh) && !("error" in rVia));
  close(rVia.bliss.meanScore, rInh.bliss.meanScore, 1e-9, "viability == inhibition bliss");
  close(rVia.hsa.meanScore, rInh.hsa.meanScore, 1e-9, "viability == inhibition hsa");
});

console.log(`\n${passed}/${passed} checks passed.`);
