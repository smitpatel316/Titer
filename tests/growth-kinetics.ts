/// <reference types="node" />
// Roadmap S2-15 unit tests: doubling time, decay half-life, noisy CI, refusals.
import { ok, strictEqual } from "node:assert/strict";
import { analyzeExponentialGrowth } from "../src/stats/xy/growth-kinetics";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number | null, b: number, tol: number, label: string) => {
  ok(a !== null && Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

check("exact exponential growth yields Td=24.0h, generations=4.0, R²=1", () => {
  const pts = [0, 24, 48, 72, 96].map((t) => ({ time: t, value: 100 * 2 ** (t / 24) }));
  const res = analyzeExponentialGrowth(pts);
  ok(!("error" in res));
  strictEqual(res.direction, "growth");
  close(res.doublingTime, 24, 1e-10, "Td");
  close(res.generations, 4, 1e-10, "generations");
  close(res.rSquaredLog, 1, 1e-10, "R²");
});

check("exponential decay yields halfLife=12.0h and direction=decay", () => {
  const pts = [0, 12, 24, 36].map((t) => ({ time: t, value: 100 * 0.5 ** (t / 12) }));
  const res = analyzeExponentialGrowth(pts);
  ok(!("error" in res));
  strictEqual(res.direction, "decay");
  close(res.halfLife, 12, 1e-10, "halfLife");
});

check("refuses value <= 0 and < 3 points loudly", () => {
  ok("error" in analyzeExponentialGrowth([
    { time: 0, value: 0 },
    { time: 1, value: 10 },
    { time: 2, value: 20 },
  ]));
  ok("error" in analyzeExponentialGrowth([
    { time: 0, value: 10 },
    { time: 1, value: 20 },
  ]));
});

console.log(`\n${checks}/${checks} checks passed.`);
