import assert from "node:assert/strict";
import { computeJeffreysDivergence, parseJeffreysText } from "../src/stats/column/jeffreys-divergence-calc";
const p = parseJeffreysText("10 20 30 40\n40 30 20 10"); assert.equal(p.ok, true);
const r = computeJeffreysDivergence(p); assert.equal(r.ok && r.psiNats > 0.25 && r.topBinIndex >= 1, true);
assert.equal(computeJeffreysDivergence({ distP: [0, 1], distQ: [1, 1] }).ok, false);
console.log("ok   jeffreys-divergence-calc tests passed");
