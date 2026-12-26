/// <reference types="node" />
// Roadmap D4-9 unit tests: hemocytometer cell concentration, viability, plate seeding, warnings.
import { ok, strictEqual } from "node:assert/strict";
import { computeCellSeedingPlan } from "../src/lib/cell-seeding";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number | null, b: number, tol: number, label: string) => {
  ok(a !== null && Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("computes exact hemocytometer concentration, viability, and 96-well recipe", () => {
  const res = computeCellSeedingPlan({
    liveCounts: [50, 50, 50, 50],
    deadCounts: [5, 5, 5, 5],
    dilutionFactor: 2,
    stockVolumeMl: 10,
    targetCellsPerWell: 5000,
    wellCount: 96,
    wellVolumeUl: 100,
    overagePct: 10,
  });
  ok(!("error" in res));
  close(res.liveCellsPerMl, 1e6, 1e-6, "cells/mL");
  close(res.viabilityPct, 100 * (200 / 220), 1e-6, "viability");
  close(res.totalSeedVolMl, 10.56, 1e-6, "totalSeedVolMl");
  close(res.cellSuspensionMl, 0.528, 1e-6, "cellSuspensionMl");
  close(res.mediaToAddMl, 10.032, 1e-6, "mediaToAddMl");
  strictEqual(res.feasibleWithoutSpin, true);
});

check("flags too-dilute stock, low viability, and refuses zero live count", () => {
  const dilute = computeCellSeedingPlan({
    liveCounts: [20, 20, 20, 20],
    deadCounts: [10, 10, 10, 10],
    dilutionFactor: 2,
    stockVolumeMl: 100,
    targetCellsPerWell: 100_000,
    wellCount: 96,
    wellVolumeUl: 100,
  });
  ok(!("error" in dilute));
  strictEqual(dilute.feasibleWithoutSpin, false);
  ok(dilute.warnings.some((w) => w.includes("Low culture viability")));
  ok(dilute.warnings.some((w) => w.includes("centrifuge")));

  ok("error" in computeCellSeedingPlan({
    liveCounts: [0, 0],
    dilutionFactor: 2,
    stockVolumeMl: 5,
    targetCellsPerWell: 5000,
    wellCount: 96,
    wellVolumeUl: 100,
  }));
});


check("sweep-176 B8: mismatched live/dead square counts are refused", () => {
  ok("error" in computeCellSeedingPlan({
    liveCounts: [50, 50, 50, 50],
    deadCounts: [5],
    dilutionFactor: 2,
    stockVolumeMl: 10,
    targetCellsPerWell: 5000,
    wellCount: 96,
    wellVolumeUl: 100,
  }));
  ok("error" in computeCellSeedingPlan({
    liveCounts: [50, 50],
    deadCounts: [5, 5, 5],
    dilutionFactor: 2,
    stockVolumeMl: 10,
    targetCellsPerWell: 5000,
    wellCount: 96,
    wellVolumeUl: 100,
  }));
});

console.log(`\n${checks}/${checks} checks passed.`);
