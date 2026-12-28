import assert from "node:assert/strict";
import { fitLogLogisticAft, parseLogLogisticAftText } from "../src/stats/survival/log-logistic-aft";

const rows = [
  { time: 4.2, event: 1 as const, x: 0 },
  { time: 5.1, event: 1 as const, x: 0 },
  { time: 6.0, event: 1 as const, x: 0 },
  { time: 7.3, event: 1 as const, x: 0 },
  { time: 8.4, event: 0 as const, x: 0 },
  { time: 5.8, event: 1 as const, x: 0.5 },
  { time: 7.9, event: 1 as const, x: 0.5 },
  { time: 9.5, event: 1 as const, x: 0.5 },
  { time: 11.2, event: 0 as const, x: 0.5 },
  { time: 9.8, event: 1 as const, x: 1 },
  { time: 12.4, event: 1 as const, x: 1 },
  { time: 15.1, event: 1 as const, x: 1 },
  { time: 18.0, event: 0 as const, x: 1 },
  { time: 14.5, event: 1 as const, x: 1.5 },
  { time: 19.2, event: 1 as const, x: 1.5 },
  { time: 22.5, event: 0 as const, x: 1.5 },
];

// 1. Positive covariate effect & scale invariance
const res = fitLogLogisticAft(rows);
assert.equal(res.ok, true);
assert.ok(res.beta1 > 0.5);
assert.ok(res.accelerationFactor > 1.6);
assert.ok(res.shape > 1);
assert.ok(res.pValue < 0.01);
assert.equal(res.tableData.columns.length, 3);

const scaled = fitLogLogisticAft(rows.map((r) => ({ ...r, x: r.x * 1e6 })));
assert.equal(scaled.ok, true);
assert.ok(Math.abs(scaled.waldZ - res.waldZ) < 1e-6);
assert.ok(Math.abs(scaled.pValue - res.pValue) < 1e-6);
assert.ok(Math.abs(scaled.logLik - res.logLik) < 1e-6);
assert.ok(Math.abs(scaled.beta1 * 1e6 - res.beta1) < 1e-6);

// 2. Degenerate guards
assert.equal(fitLogLogisticAft(rows.slice(0, 5)).ok, false);
assert.equal(fitLogLogisticAft(rows.map((r) => ({ ...r, x: 2 }))).ok, false);
assert.equal(fitLogLogisticAft(rows.map((r) => ({ ...r, event: 0 }))).ok, false);
assert.equal(fitLogLogisticAft([{ time: 0, event: 1, x: 0 }, ...rows.slice(1)]).ok, false);

// 3. Header skipping doesn't swallow corrupt numeric row
assert.equal(parseLogLogisticAftText("time, event, x\n5, 1, 0\n6, 1, 1").ok, true);
assert.equal(parseLogLogisticAftText("NaN, 1, 0\n6, 1, 1").ok, false);
assert.equal(parseLogLogisticAftText("abc, 1, 0").ok, false);

console.log("log-logistic-aft: 3/3 checks passed");
