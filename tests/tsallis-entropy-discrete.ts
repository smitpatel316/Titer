import assert from "node:assert/strict";
import { computeTsallisEntropyDiscrete, parseTsallisText } from "../src/stats/column/tsallis-entropy-discrete";
const p = parseTsallisText("10 20 30 40"); assert.equal(p.ok, true);
const r = computeTsallisEntropyDiscrete(p); assert.equal(r.ok && r.sqNats > 0 && r.normalized <= 1, true);
const sh = computeTsallisEntropyDiscrete({ weights: [1, 1], q: 1 }); assert.equal(sh.ok && Math.abs(sh.sqNats - Math.LN2) < 1e-6, true);
assert.equal(computeTsallisEntropyDiscrete({ weights: [0, 0] }).ok, false);
console.log("ok   tsallis-entropy-discrete tests passed");
