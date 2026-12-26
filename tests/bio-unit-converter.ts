/// <reference types="node" />
// Roadmap D4-7 unit tests: molar/mass/cross-family conversions, stock mass, C1V1, refusals.
import { ok } from "node:assert/strict";
import {
  computeStockMassMg,
  convertConcentration,
  solveC1V1,
} from "../src/lib/bio-unit-converter";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number | { error: string }, expected: number, tol: number, label: string) => {
  ok(typeof a === "number" && Math.abs(a - expected) <= tol, `${label}: got ${JSON.stringify(a)}, expected ${expected}`);
};

check("converts exact SI units within molar and mass families without MW", () => {
  close(convertConcentration(1, "mM", "uM"), 1000, 1e-12, "mM->uM");
  close(convertConcentration(1, "mg/mL", "ug/mL"), 1000, 1e-12, "mg/mL->ug/mL");
});

check("converts across mass and molarity using MW and computes stock mass & C1V1", () => {
  close(convertConcentration(10, "ug/mL", "uM", 500), 20, 1e-12, "10 ug/mL @500Da -> 20 uM");
  close(convertConcentration(20, "uM", "ug/mL", 500), 10, 1e-12, "20 uM @500Da -> 10 ug/mL");

  const mass = computeStockMassMg(10, "mM", 2, 500);
  ok(!("error" in mass));
  close(mass.massMg, 10, 1e-12, "10 mM 500Da 2mL = 10 mg");

  const dil = solveC1V1({ c1: 1000, c2: 50, v2Ul: 500 });
  ok(!("error" in dil));
  close(dil.v1StockUl, 25, 1e-12, "V1");
  close(dil.diluentUl, 475, 1e-12, "diluent");
  close(dil.dilutionFactor, 20, 1e-12, "factor");
});

check("refuses missing MW on cross-family conversion and C2 > C1 loudly", () => {
  const noMw = convertConcentration(10, "ug/mL", "uM");
  ok(typeof noMw === "object" && "error" in noMw);

  const badDil = solveC1V1({ c1: 10, c2: 50, v2Ul: 100 });
  ok("error" in badDil);
});

console.log(`\n${checks}/${checks} checks passed.`);
