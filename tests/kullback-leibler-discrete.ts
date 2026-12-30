import assert from "node:assert/strict";
import { computeKullbackLeiblerDiscrete, parseKlDiscreteText } from "../src/stats/column/kullback-leibler-discrete";
const p = parseKlDiscreteText("10 20 30 40\n40 30 20 10");
assert.equal(p.ok, true);
const r = computeKullbackLeiblerDiscrete(p);
assert.equal(r.ok && r.klPQBits > 0 && Math.abs(r.jeffreysBits - (r.klPQBits + r.klQPBits)) < 1e-12, true);
assert.equal(computeKullbackLeiblerDiscrete({ distP: [0, 1], distQ: [1, 1] }).ok, false);
console.log("ok   kullback-leibler-discrete tests passed");
