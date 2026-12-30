import assert from "node:assert/strict";
import { computeEwmaControlLimits, parseEwmaSeriesText } from "../src/stats/column/ewma-control-limits";

const p = parseEwmaSeriesText("10 10.2 10.5 11.2 12.8 14.5 15.0");
assert.ok(p.ok);
const r = computeEwmaControlLimits(p);
assert.ok(
  r.ok &&
    r.n === 7 &&
    r.firstOocIndex === 6 &&
    r.oocCount === 2 &&
    Math.abs(r.uclInf - 10.9) < 1e-9 &&
    r.lastZ > r.uclInf,
);
const stable = computeEwmaControlLimits({ values: [10, 10.1, 9.9, 10.0, 10.2, 9.8] });
assert.ok(stable.ok && stable.firstOocIndex === null && stable.oocCount === 0);
assert.ok(!parseEwmaSeriesText("10 11 12").ok);
assert.ok(!computeEwmaControlLimits({ values: [10, 11, 12, 13], sigma: 0 }).ok);
assert.ok(!computeEwmaControlLimits({ values: [10, 11, 12, 13], lambda: 1.5 }).ok);
console.log("1/1 ewma-control-limits tests passed.");
