import assert from "node:assert/strict";
import { computeBuishandRangeChangepoint, parseBuishandSeriesText } from "../src/stats/column/buishand-range-changepoint";

const p = parseBuishandSeriesText("10 10.5 9.8 10.2 10.1 15.1 14.9 15.3 15.0 14.8");
assert.ok(p.ok);
const r = computeBuishandRangeChangepoint(p);
assert.ok(r.ok && r.changeIndex === 5 && r.preMean < 11 && r.postMean > 14 && r.sigTier.includes("0.01"));
assert.ok(!parseBuishandSeriesText("1 2 3 4 5").ok);
assert.ok(!computeBuishandRangeChangepoint({ values: Array(10).fill(5) }).ok);
console.log("1/1 buishand-range-changepoint tests passed.");
