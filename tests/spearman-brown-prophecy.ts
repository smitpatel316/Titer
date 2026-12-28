import assert from "node:assert/strict";
import { computeSpearmanBrownProphecy } from "../src/stats/column/spearman-brown-prophecy";

const r = computeSpearmanBrownProphecy({ r1: 0.7, kFactor: 3, targetR: 0.9, rxyObs: 0.55 });
assert.ok(r.ok);
assert.ok(Math.abs(r.rPredicted - 2.1 / 2.4) < 1e-6);
assert.ok(Math.abs(r.requiredK - (0.9 * 0.3) / (0.7 * 0.1)) < 1e-6);
assert.ok(Math.abs(r.rTrueAtten - 0.55 / 0.7) < 1e-6);
assert.ok(!computeSpearmanBrownProphecy({ r1: 1.2, kFactor: 3 }).ok);
console.log("1/1 spearman-brown-prophecy tests passed.");