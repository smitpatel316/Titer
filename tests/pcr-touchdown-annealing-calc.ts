/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computePcrAnnealing,
  computePcrMasterMix,
  computeTouchdownSchedule,
} from "../src/lib/pcr-touchdown-annealing-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("polymerase-specific annealing Ta and mismatch penalty", () => {
  const taq = computePcrAnnealing({ tmFwdC: 62, tmRevC: 60, polymerase: "taq" });
  assert.ok(taq.ok && taq.recommendedTaC === 55);

  const phusion = computePcrAnnealing({ tmFwdC: 70, tmRevC: 72, polymerase: "phusion" });
  assert.ok(phusion.ok && phusion.recommendedTaC === 72);

  const q5 = computePcrAnnealing({ tmFwdC: 62, tmRevC: 60, polymerase: "q5", mismatches: 2 });
  assert.ok(q5.ok && q5.recommendedTaC === 58);

  const bad = computePcrAnnealing({ tmFwdC: 60, tmRevC: 60, polymerase: "pfu" as "taq" });
  assert.ok(!bad.ok && bad.error.includes("polymerase"));
});

check("touchdown ramp schedule and master-mix volumes", () => {
  const td = computeTouchdownSchedule({ startTempC: 68, endTempC: 58, stepPerCycleC: 1, plateauCycles: 20 });
  assert.ok(td.ok && td.rampCycles === 11 && td.totalCycles === 31);

  const mm = computePcrMasterMix({ reactionCount: 10, reactionVolUl: 25, overagePct: 10 });
  assert.ok(mm.ok);
  assert.ok(Math.abs(mm.effectiveReactions - 11) < 1e-9);
  assert.ok(Math.abs(mm.buffer2xTotalUl - 137.5) < 1e-9);
  assert.ok(Math.abs(mm.totalVolumeUl - 264) < 1e-9);
});

console.log(`\n${passed}/${passed} checks passed.`);
