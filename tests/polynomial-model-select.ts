import assert from "node:assert/strict";
import {
  evaluatePolynomial,
  fitPolynomialModelSelect,
} from "../src/stats/xy/polynomial-model-select";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D4: large-offset x SSE from scaled basis; tiny-y not declared exact", () => {
  const jitter = [0.1, -0.1, 0.08, -0.08, 0.1, -0.1, 0.08, -0.08, 0.1, -0.1];
  const big = jitter.map((j, i) => ({ x: 1e6 + i, y: 2 + 3 * i + 0.5 * i * i + j }));
  const res = fitPolynomialModelSelect(big, { maxDegree: 4 });
  assert.ok(!("error" in res));
  assert.equal(res.recommendedDegree, 2);
  assert.ok(res.models[1]!.sse > 0 && res.models[1]!.sse < 0.2);

  const tiny = jitter.map((j, x) => ({ x, y: 1e-13 * (2 + 3 * x + 0.5 * x * x + j) }));
  const tres = fitPolynomialModelSelect(tiny, { maxDegree: 3 });
  assert.ok(!("error" in tres));
  assert.equal(tres.recommendedDegree, 2);
  assert.ok(Number.isFinite(tres.models[0]!.aicc));
});

console.log(`ok   ${name}`);
  passed++;
}

check("quadratic + small noise selects Degree 2 via AICc and Extra-SS F-test", () => {
  const jitter = [0.1, -0.1, 0.08, -0.08, 0.1, -0.1, 0.08, -0.08, 0.1, -0.1];
  const pts = jitter.map((j, x) => ({ x, y: 2 + 3 * x + 0.5 * x * x + j }));
  const res = fitPolynomialModelSelect(pts, { maxDegree: 3 });
  assert.ok(!("error" in res));
  assert.equal(res.recommendedDegree, 2);
  const d2 = res.models[1]!;
  const d3 = res.models[2]!;
  assert.ok(d2.pVsPrev !== null && d2.pVsPrev < 1e-6);
  assert.ok(d3.pVsPrev !== null && d3.pVsPrev > 0.1);
});

check("linear + noise selects Degree 1 and unscaled coeffs match exactly", () => {
  const jitter = [0.1, -0.1, 0.05, -0.05, 0.09, -0.09, 0.06, -0.06, 0.08, -0.08];
  const pts = jitter.map((j, x) => ({ x, y: 1 + 2 * x + j }));
  const res = fitPolynomialModelSelect(pts, { maxDegree: 3 });
  assert.ok(!("error" in res));
  assert.equal(res.recommendedDegree, 1);

  assert.equal(evaluatePolynomial([1, -2, 3], 4), 1 - 8 + 48);

  const exactQuad = Array.from({ length: 8 }, (_, x) => ({ x, y: 1 - 2 * x + 3 * x * x }));
  const qRes = fitPolynomialModelSelect(exactQuad, { maxDegree: 3 });
  assert.ok(!("error" in qRes));
  const c = qRes.models[1]!.coeffs;
  assert.ok(Math.abs(c[0]! - 1) < 1e-6);
  assert.ok(Math.abs(c[1]! + 2) < 1e-6);
  assert.ok(Math.abs(c[2]! - 3) < 1e-6);
});

check("refuses insufficient points or too few distinct X values", () => {
  assert.ok(
    "error" in
      fitPolynomialModelSelect(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
          { x: 2, y: 3 },
          { x: 3, y: 4 },
        ],
        { maxDegree: 3 },
      ),
  );
  assert.ok(
    "error" in
      fitPolynomialModelSelect(
        Array.from({ length: 8 }, (_, i) => ({ x: i % 2, y: i })),
        { maxDegree: 3 },
      ),
  );
});

console.log(`polynomial-model-select: ${passed} passed`);
