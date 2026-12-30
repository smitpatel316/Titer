import assert from "node:assert/strict";
import { computeRenyiEntropyDiscrete, parseRenyiText } from "../src/stats/column/renyi-entropy-discrete";
const p = parseRenyiText("10 20 30 40"); assert.equal(p.ok, true);
const r = computeRenyiEntropyDiscrete(p); assert.equal(r.ok && r.h2Bits > 1 && r.hInfBits <= r.h2Bits, true);
const sh = computeRenyiEntropyDiscrete({ weights: [1, 1, 1, 1], alpha: 1 }); assert.equal(sh.ok && Math.abs(sh.hAlphaBits - 2) < 1e-6, true);
assert.equal(computeRenyiEntropyDiscrete({ weights: [0, 0] }).ok, false);
console.log("ok   renyi-entropy-discrete tests passed");
