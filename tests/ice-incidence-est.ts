import assert from "node:assert/strict";
import { computeIceRichness, parseIceText } from "../src/stats/column/ice-incidence-est";
assert.equal(parseIceText("1 1 2 2 3 5 11 12").ok, true);
const r = computeIceRichness({ incidences: [1, 1, 2, 2, 3, 5, 11, 12], nSamples: 12 });
assert.equal(r.ok, true); assert.equal(r.sFreq, 2); assert.equal(r.sInfreq, 6);
assert.ok(Math.abs(r.cIce - (1 - 2 / 14)) < 1e-12); assert.ok(r.sIce >= r.sObs);
assert.equal(computeIceRichness({ incidences: [1, 1, 11], nSamples: 12 }).ok, false);
console.log("ok   ice-incidence-est tests passed");
