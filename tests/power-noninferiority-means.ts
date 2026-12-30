import assert from "node:assert/strict";
import { computePowerNoninferiorityMeans } from "../src/stats/column/power-noninferiority-means";

const r = computePowerNoninferiorityMeans({ sd: 10, marginDelta: 5, trueDiff: 0, alpha: 0.025, power: 0.8 });
assert.ok(r.ok && r.n1 >= 60 && r.n1 <= 65 && r.achievedPower >= 0.8);
assert.ok(!computePowerNoninferiorityMeans({ sd: 10, marginDelta: 5, trueDiff: -6 }).ok);
assert.ok(!computePowerNoninferiorityMeans({ sd: -2, marginDelta: 5 }).ok);
console.log("1/1 power-noninferiority-means tests passed.");
