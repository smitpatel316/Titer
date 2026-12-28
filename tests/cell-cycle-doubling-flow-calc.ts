/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeCfseProliferation,
  computePassageSchedule,
  computeSPhaseTransit,
  parseGenerationCountsText,
} from "../src/lib/cell-cycle-doubling-flow-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("CFSE Roederer indices exact identity on pure G2 cells", () => {
  const parsed = parseGenerationCountsText("0, 0, 400");
  assert.ok(parsed.ok);
  const res = computeCfseProliferation({ genCounts: parsed.genCounts });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.originalCells - 100) < 1e-9);
  assert.ok(Math.abs(res.divisionIndex - 2.0) < 1e-9);
  assert.ok(Math.abs(res.proliferationIndex - 2.0) < 1e-9);
  assert.ok(Math.abs(res.pctDivided - 100) < 1e-9);
  assert.ok(Math.abs(res.expansionIndex - 4.0) < 1e-9);
});

check("Begg S-phase transit and flask passage schedule", () => {
  const sp = computeSPhaseTransit({ relativeMovement: 0.75, labelingTimeHr: 4, labelingIndex: 0.32 });
  assert.ok(sp.ok && Math.abs(sp.sPhaseHr - 8.0) < 1e-9 && Math.abs(sp.tPotHr - 20.0) < 1e-9);

  const pas = computePassageSchedule({ seedCells: 200000, doublingTimeHr: 24, maxCapacityCells: 1000000, targetConfluencePct: 80 });
  assert.ok(pas.ok && Math.abs(pas.doublings - 2.0) < 1e-9 && Math.abs(pas.hoursToPassage - 48) < 1e-9);

  assert.ok(!parseGenerationCountsText("100, bad").ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
