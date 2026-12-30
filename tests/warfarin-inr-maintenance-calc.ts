import assert from "node:assert/strict";
import {
  computeWarfarinSplitDailyRegimen,
  computeWarfarinTtrRosendaal,
  computeWarfarinWeeklyAdjPct,
  parseStrictFinite,
} from "../src/lib/warfarin-inr-maintenance-calc";

assert.equal(parseStrictFinite("35"), 35);
assert.equal(parseStrictFinite("  "), null);
const adj = computeWarfarinWeeklyAdjPct({ currentWeeklyMg: 35, measuredInr: 1.7 });
assert.ok(adj.ok && adj.pctChange === 10 && Math.abs(adj.newWeeklyMg - 38.5) < 1e-9);
const split = computeWarfarinSplitDailyRegimen({ weeklyMg: 35 });
assert.ok(split.ok && Math.abs(split.avgDailyMg - 5.0) < 1e-9);
const ttr = computeWarfarinTtrRosendaal({ inr1: 1.7, inr2: 2.5, intervalDays: 14 });
assert.ok(ttr.ok && Math.abs(ttr.daysInRange - 8.75) < 1e-9 && Math.abs(ttr.ttrPct - 62.5) < 1e-9);
assert.ok(!computeWarfarinWeeklyAdjPct({ currentWeeklyMg: 0, measuredInr: 2.0 }).ok);
assert.ok(!computeWarfarinSplitDailyRegimen({ weeklyMg: -5 }).ok);
assert.ok(!computeWarfarinTtrRosendaal({ inr1: 2.0, inr2: 2.5, intervalDays: 0 }).ok);
console.log("1/1 warfarin-inr-maintenance-calc tests passed.");
