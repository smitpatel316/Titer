import assert from "node:assert/strict";
import { computeHurlbertPie, parseHurlbertPieText } from "../src/stats/column/hurlbert-pie-calc";
assert.equal(parseHurlbertPieText("10 20 30 40").ok, true);
const r = computeHurlbertPie({ counts: [10, 20, 30, 40] });
assert.equal(r.ok, true);
assert.ok(Math.abs(r.simpsonD - 0.3) < 1e-12);
assert.ok(Math.abs(r.pie - (100 / 99) * 0.7) < 1e-12);
assert.equal(computeHurlbertPie({ counts: [1, 1, 1, 1] }).ok, false);
console.log("ok   hurlbert-pie-calc tests passed");
