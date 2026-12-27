import assert from "node:assert/strict";
import { fitPoissonRegressionQuick } from "../src/stats/xy/poisson-regression-quick";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D9: integer counts, maxIterations validation, x-offset invariance, quasi gating", () => {
  assert.ok(
    "error" in fitPoissonRegressionQuick([
      { x: 0, count: 1.5 }, { x: 1, count: 2 }, { x: 2, count: 4 },
    ]),
  );
  assert.ok(
    "error" in fitPoissonRegressionQuick(
      [{ x: 0, count: 1 }, { x: 1, count: 2 }, { x: 2, count: 4 }],
      { maxIterations: 0 },
    ),
  );
  const offset = fitPoissonRegressionQuick(
    [5, 10, 20, 40, 80].map((count, i) => ({ x: 1e9 + i, count })),
  );
  assert.ok(!("error" in offset));
  assert.ok(Math.abs(offset.irr - 2.0) < 1e-8);
  assert.ok(Math.abs(offset.slope - Math.LN2) < 1e-8);
  // Not overdispersed -> quasi SE equals model SE (no silent inflation).
  assert.equal(offset.quasiSlopeSe, offset.slopeSe);
});

console.log(`ok   ${name}`);
  passed++;
}

check("exact doubling rate yields IRR = 2.0, slope = ln(2), residual deviance ≈ 0", () => {
  const res = fitPoissonRegressionQuick([
    { x: 0, count: 5, exposure: 1 },
    { x: 1, count: 10, exposure: 1 },
    { x: 2, count: 20, exposure: 1 },
    { x: 3, count: 40, exposure: 1 },
    { x: 4, count: 80, exposure: 1 },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.irr - 2.0) < 1e-8);
  assert.ok(Math.abs(res.slope - Math.LN2) < 1e-8);
  assert.ok(res.residualDeviance < 1e-8);
  assert.equal(res.overdispersed, false);
});

check("exposure offset invariance preserves exact IRR and intercept", () => {
  const base = fitPoissonRegressionQuick([
    { x: 0, count: 5, exposure: 1 },
    { x: 1, count: 10, exposure: 1 },
    { x: 2, count: 20, exposure: 1 },
    { x: 3, count: 40, exposure: 1 },
  ]);
  const scaled = fitPoissonRegressionQuick([
    { x: 0, count: 10, exposure: 2 },
    { x: 1, count: 30, exposure: 3 },
    { x: 2, count: 80, exposure: 4 },
    { x: 3, count: 40, exposure: 1 },
  ]);
  assert.ok(!("error" in base) && !("error" in scaled));
  assert.ok(Math.abs(base.intercept - scaled.intercept) < 1e-8);
  assert.ok(Math.abs(base.irr - scaled.irr) < 1e-8);
});

check("overdispersed counts flag overdispersed and inflate quasi SE", () => {
  const od = fitPoissonRegressionQuick([
    { x: 0, count: 2 },
    { x: 0, count: 25 },
    { x: 1, count: 4 },
    { x: 1, count: 45 },
    { x: 2, count: 10 },
    { x: 2, count: 95 },
  ]);
  assert.ok(!("error" in od));
  assert.equal(od.overdispersed, true);
  assert.ok(od.quasiSlopeSe > od.slopeSe);

  assert.ok("error" in fitPoissonRegressionQuick([{ x: 0, count: -1 }, { x: 1, count: 2 }, { x: 2, count: 4 }]));
  assert.ok("error" in fitPoissonRegressionQuick([{ x: 0, count: 0 }, { x: 1, count: 0 }, { x: 2, count: 0 }]));
});

console.log(`poisson-regression-quick: ${passed} passed`);
