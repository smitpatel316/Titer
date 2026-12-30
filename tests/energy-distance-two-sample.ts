import assert from "node:assert/strict";
import { computeEnergyDistanceTwoSample, parseEnergyDistanceText } from "../src/stats/column/energy-distance-two-sample";
const p = parseEnergyDistanceText("1 2 3 4 5\n5 6 7 8 9");
assert.equal(p.ok, true);
const r = computeEnergyDistanceTwoSample(p);
assert.equal(r.ok && r.energyDistance > 4 && r.normalizedE > 0.5, true);
assert.equal(computeEnergyDistanceTwoSample({ groupA: [1, 2], groupB: [3, 4] }).ok, false);
console.log("ok   energy-distance-two-sample tests passed");
