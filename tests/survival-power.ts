/// <reference types="node" />
// Roadmap S2-12 unit tests: Schoenfeld & Freedman survival sample size and power round-trip.
import { ok, strictEqual } from "node:assert/strict";
import {
  computeSurvivalPowerForEvents,
  computeSurvivalSampleSize,
} from "../src/stats/survival/survival-power";

let checks = 0;
const hasError = (v: unknown): boolean => typeof v === "object" && v !== null && "error" in v;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

check("Schoenfeld and Freedman match standard HR=0.5, alpha=0.05, power=0.80 benchmarks", () => {
  const sch = computeSurvivalSampleSize({ hazardRatio: 0.5, alpha: 0.05, power: 0.8, method: "schoenfeld" });
  ok(!("error" in sch));
  strictEqual(sch.requiredEvents, 66);
  strictEqual(sch.nTotal, 66);

  const fre = computeSurvivalSampleSize({ hazardRatio: 0.5, alpha: 0.05, power: 0.8, method: "freedman" });
  ok(!("error" in fre));
  strictEqual(fre.requiredEvents, 71);
});

check("eventProbability=0.5 doubles total N and power round-trip hits >= 0.80", () => {
  const half = computeSurvivalSampleSize({
    hazardRatio: 0.5,
    alpha: 0.05,
    power: 0.8,
    eventProbability: 0.5,
  });
  ok(!("error" in half));
  strictEqual(half.requiredEvents, 66);
  strictEqual(half.nTotal, 132);

  const pwr = computeSurvivalPowerForEvents(66, 0.5, { alpha: 0.05, allocationRatio: 1 });
  ok(typeof pwr === "number" && pwr >= 0.8 && pwr < 0.82);
});

check("refuses HR=1 and HR<=0 loudly", () => {
  ok("error" in computeSurvivalSampleSize({ hazardRatio: 1 }));
  ok("error" in computeSurvivalSampleSize({ hazardRatio: 0 }));
  ok("error" in computeSurvivalSampleSize({ hazardRatio: -0.5 }));
});

check("sweep176 A7/A15: power at/below alpha/2 and unvalidated power-for-events refused", () => {
  ok("error" in computeSurvivalSampleSize({ hazardRatio: 0.5, alpha: 0.05, power: 0.01 }));
  ok("error" in computeSurvivalSampleSize({ hazardRatio: 0.5, alpha: 0.6, power: 0.8 }));
  ok(hasError(computeSurvivalPowerForEvents(66, 0.5, { allocationRatio: -1 })));
  ok(hasError(computeSurvivalPowerForEvents(66, 0.5, { alpha: 0 })));
  ok(hasError(computeSurvivalPowerForEvents(66, 0.5, { alpha: 1.5 })));
});

console.log(`\n${checks}/${checks} checks passed.`);
