import assert from "node:assert/strict";
import { computePCurveEvidential, parsePValueList } from "../src/stats/column/p-curve-evidential";

// 1. Strongly right-skewed p-curve shows evidential value
const ev = computePCurveEvidential([0.001, 0.002, 0.004, 0.007, 0.009, 0.015, 0.021, 0.038]);
assert.equal(ev.ok, true);
assert.equal(ev.verdict, "Evidential value");
assert.ok(ev.fullZ < -2);
assert.ok(ev.fullP < 0.01);
assert.ok(ev.halfZ !== null && ev.halfP !== null);

// 2. Left-skewed p-curve (p-hacking signature) lacks evidential value
const hack = computePCurveEvidential([0.041, 0.043, 0.045, 0.046, 0.048, 0.049]);
assert.equal(hack.ok, true);
assert.equal(hack.verdict, "Insufficient / absent");
assert.ok(hack.fullZ > 1);

// 3. Guards & parser
assert.equal(computePCurveEvidential([0.01, 0.02, 0.03, 0.04]).ok, false);
assert.equal(computePCurveEvidential([0, 0.01, 0.02, 0.03, 0.04]).ok, false);
assert.equal(parsePValueList("0.01, bad, 0.02").ok, false);

console.log("p-curve-evidential: 3/3 checks passed");
