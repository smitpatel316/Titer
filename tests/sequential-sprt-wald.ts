/// <reference types="node" />
import assert from "node:assert/strict";
import { computeWaldSprt, parseSprtSeries } from "../src/stats/column/sequential-sprt-wald";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("binomial SPRT hits exact upper bound A and computes ASN", () => {
  const parsed = parseSprtSeries("1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1");
  assert.ok(parsed.ok);
  const res = computeWaldSprt({
    model: "binomial",
    values: parsed.values,
    h0: 0.2,
    h1: 0.5,
    alpha: 0.05,
    beta: 0.1,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.upperBoundA - Math.log(0.9 / 0.05)) < 1e-9);
  assert.ok(Math.abs(res.lowerBoundB - Math.log(0.1 / 0.95)) < 1e-9);
  assert.equal(res.decision, "Accept H1");
  assert.ok(res.stoppingStep !== null && res.stoppingStep <= parsed.values.length);
  assert.ok(res.asnH0 > 0 && res.asnH1 > 0);
});

check("normal SPRT accepts H0 for stream centered at h0", () => {
  const res = computeWaldSprt({
    model: "normal",
    values: [-0.2, 0.1, -0.3, -0.1, -0.4, 0.0, -0.2],
    h0: 0,
    h1: 1,
    sigma: 1,
    alpha: 0.05,
    beta: 0.1,
  });
  assert.ok(res.ok);
  assert.equal(res.decision, "Accept H0");
  assert.equal(res.stoppingStep, 4);
});

check("rejects invalid model, non-binary binomial obs, and bad alpha/beta", () => {
  const badModel = computeWaldSprt({ model: "poisson" as "normal", values: [1], h0: 0, h1: 1 });
  assert.ok(!badModel.ok && badModel.error.includes("model"));

  const badBin = computeWaldSprt({ model: "binomial", values: [0, 2, 1], h0: 0.2, h1: 0.5 });
  assert.ok(!badBin.ok && badBin.error.includes("0 or 1"));

  const badParse = parseSprtSeries("1, 0, bad");
  assert.ok(!badParse.ok && badParse.error.includes("bad"));

  const badAlpha = computeWaldSprt({ model: "normal", values: [0.5], h0: 0, h1: 1, alpha: 0.6 });
  assert.ok(!badAlpha.ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
