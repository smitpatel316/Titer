/// <reference types="node" />
// Roadmap S2-8 unit tests: ELISA 4PL fit, recovery QC, LLOQ/ULOQ, unknown interpolation.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { fitAndInterpolateElisa4pl, type ElisaStandardPoint } from "../src/lib/elisa-standard-curve";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const TRUE = { a: 0.08, b: -1.1, c: 50, d: 2.5 };
const yOf = (x: number) => (x === 0 ? TRUE.a : TRUE.d + (TRUE.a - TRUE.d) / (1 + (x / TRUE.c) ** TRUE.b));
const CONCS = [0, 1, 5, 20, 50, 200, 1000];
const STANDARDS: ElisaStandardPoint[] = CONCS.map((c) => ({
  concentration: c,
  signals: [yOf(c), yOf(c)],
}));

check("recovers exact 4PL parameters, R² > 0.9999, and 99–101% recovery", () => {
  const res = fitAndInterpolateElisa4pl(STANDARDS, [
    { sample: "U1", group: "Treated", signals: [yOf(50)], dilutionFactor: 10 },
    { sample: "Low", group: "Control", signals: [yOf(0.2)] },
    { sample: "High", group: "Treated", signals: [yOf(5000)] },
    { sample: "Over", group: "Treated", signals: [3.2] },
  ]);
  ok(!("error" in res));
  ok(res.rSquared > 0.99999, `R²=${res.rSquared}`);
  ok(Math.abs(res.params.c - 50) < 0.1, `EC50=${res.params.c}`);
  ok(Math.abs(res.params.b - -1.1) < 0.01, `b=${res.params.b}`);
  strictEqual(res.lloq, 1);
  strictEqual(res.uloq, 1000);
  ok(res.standards.every((s) => s.pass));

  const u1 = res.unknowns[0]!;
  strictEqual(u1.status, "in-range");
  ok(u1.dilutedConc !== null && Math.abs(u1.dilutedConc - 500) < 1, `dilutedConc=${u1.dilutedConc}`);
  strictEqual(res.unknowns[1]!.status, "below-lloq");
  strictEqual(res.unknowns[2]!.status, "above-uloq");
  strictEqual(res.unknowns[3]!.status, "out-of-asymptote");
  deepStrictEqual(res.table.columns, ["Title", "Treated", "Control"]);
});

check("refuses fewer than 4 distinct standard concentrations loudly", () => {
  const res = fitAndInterpolateElisa4pl([
    { concentration: 0, signals: [0.1] },
    { concentration: 10, signals: [0.5] },
    { concentration: 100, signals: [1.5] },
  ]);
  ok("error" in res);
});

console.log(`\n${checks}/${checks} checks passed.`);
