import assert from "node:assert/strict";
import { computeCohenWChiEffect, parseCohenWPairedText } from "../src/stats/column/cohen-w-chi-effect";

// p0=[0.25,0.25,0.25,0.25], p1=[0.40,0.25,0.20,0.15] => sum((p1-p0)^2/p0) = (0.0225+0+0.0025+0.01)/0.25 = 0.14
const r = computeCohenWChiEffect({ p0: [0.25, 0.25, 0.25, 0.25], p1: [0.40, 0.25, 0.20, 0.15], sampleSizeN: 100 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs((r.wSquared as number) - 0.14) < 1e-12);
  assert.ok(Math.abs(r.cohenW - Math.sqrt(0.14)) < 1e-12);
  assert.ok(Math.abs((r.noncentralityLambda as number) - 14) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

// Identical distributions => w = 0
const eq = computeCohenWChiEffect({ p0: [0.5, 0.5], p1: [0.5, 0.5], sampleSizeN: 50 });
assert.equal(eq.ok, true);
if (eq.ok) assert.equal(eq.cohenW, 0);

assert.equal(computeCohenWChiEffect({ p0: [0.5, 0.3], p1: [0.5, 0.5], sampleSizeN: 50 }).ok, false);
assert.equal(computeCohenWChiEffect({ p0: [0, 1], p1: [0.5, 0.5], sampleSizeN: 50 }).ok, false);
assert.equal(parseCohenWPairedText("0.5 0.5").ok, false);
console.log("ok   cohen-w-chi-effect tests passed");
