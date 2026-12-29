import assert from "node:assert/strict";
import { computePredictionErrorMetrics, parseObservedPredictedText } from "../src/stats/xy/prediction-error-metrics";
const r = computePredictionErrorMetrics({ pairs: [
  {observed:1,predicted:1},{observed:2,predicted:2},{observed:3,predicted:4}] });
assert.ok(r.ok && Math.abs(r.rmse - Math.sqrt(1/3)) < 1e-12 && Math.abs(r.mae - 1/3) < 1e-12
  && Math.abs(r.bias - 1/3) < 1e-12 && r.r2 === 0.5);
const p = parseObservedPredictedText("observed,predicted\n1,1\n2,2");
assert.ok(p.ok && p.pairs.length === 2);
assert.ok(!parseObservedPredictedText("NaN,1\n2,2").ok);
assert.ok(!computePredictionErrorMetrics({ pairs: [{observed:1,predicted:1}] }).ok);
console.log("1/1 prediction-error-metrics tests passed.");
