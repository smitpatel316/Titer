/// <reference types="node" />
// Roadmap D4-6 unit tests: serial dilution math, mass balance, warnings, XY TableData.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { buildSerialDilutionRecipe } from "../src/lib/serial-dilution";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact 1:3 concentrations, mass balance, and XY TableData", () => {
  const res = buildSerialDilutionRecipe({
    topConcentration: 90,
    stockConcentration: 9000,
    dilutionFactor: 3,
    steps: 4,
    replicates: 3,
    wellVolumeUl: 100,
    overagePct: 10,
    unit: "nM",
    includeZeroControl: true,
  });
  ok(!("error" in res));
  strictEqual(res.rows.length, 5);
  close(res.rows[0]!.concentration, 90, 1e-12, "D1");
  close(res.rows[1]!.concentration, 30, 1e-12, "D2");
  close(res.rows[2]!.concentration, 10, 1e-12, "D3");
  for (const r of res.rows) {
    close(r.transferUl + r.diluentUl, r.finalPrepUl, 1e-9, `mass balance ${r.label}`);
  }
  deepStrictEqual(res.table.columns, ["Title", "Conc (nM)", "Response:Y1", "Response:Y2", "Response:Y3"]);
  strictEqual(res.table.rows.length, 5);
});

check("flags < 1 uL pipetting warning and refuses invalid stock/factor loudly", () => {
  const tiny = buildSerialDilutionRecipe({
    topConcentration: 1,
    stockConcentration: 1_000_000,
    dilutionFactor: 10,
    steps: 3,
    replicates: 1,
    wellVolumeUl: 50,
    unit: "µM",
  });
  ok(!("error" in tiny));
  ok(tiny.warnings.some((w) => w.includes("< 1 µL")));

  ok("error" in buildSerialDilutionRecipe({
    topConcentration: 100,
    stockConcentration: 50,
    dilutionFactor: 3,
    steps: 4,
    replicates: 2,
    wellVolumeUl: 100,
    unit: "nM",
  }));
  ok("error" in buildSerialDilutionRecipe({
    topConcentration: 10,
    stockConcentration: 1000,
    dilutionFactor: 1,
    steps: 4,
    replicates: 2,
    wellVolumeUl: 100,
    unit: "nM",
  }));
});


check("sweep-176 B1: every step's transfer/finalPrep ratio is exactly 1/DF, including the last", () => {
  const res = buildSerialDilutionRecipe({
    topConcentration: 90,
    stockConcentration: 9000,
    dilutionFactor: 3,
    steps: 4,
    replicates: 3,
    wellVolumeUl: 100,
    overagePct: 10,
    unit: "nM",
    includeZeroControl: true,
  });
  ok(!("error" in res));
  if ("error" in res) return;
  // Rows D2..D4 (index 1..3) each receive carryVol from the previous step.
  for (let i = 1; i < 4; i++) {
    close(res.rows[i]!.transferUl / res.rows[i]!.finalPrepUl, 1 / 3, 1e-12, `ratio D${i + 1}`);
  }
  // D4 concentration implied by the pipetting volumes: D3 (10 nM) / 3.
  const impliedD4 =
    res.rows[2]!.concentration * (res.rows[3]!.transferUl / res.rows[3]!.finalPrepUl);
  close(impliedD4, 10 / 3, 1e-12, "implied D4");
  close(res.rows[3]!.concentration, 10 / 3, 1e-12, "stated D4");
});

console.log(`\n${checks}/${checks} checks passed.`);
