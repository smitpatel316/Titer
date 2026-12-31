// Sweep199 pins (UNRUN at lane time; drain runs FAIL-on-base/PASS):
// honest-overflow for Phi chi2 / SS3 ratio, raw (unscaled) exported
// sums for Ruzicka/Steinhaus, Lennon denom null past finite range,
// Hamann/Phi/SS3 panels render >1.79e308 instead of blank/crash.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computePhiBinary } from "../../src/stats/column/phi-binary-corr";
import { computeSokalSneath3 } from "../../src/stats/column/sokal-sneath3-sim";
import { computeRuzickaSim } from "../../src/stats/column/ruzicka-sim-calc";
import { computeSteinhausSim } from "../../src/stats/column/steinhaus-sim-calc";
import { computeLennonBetaSim } from "../../src/stats/column/lennon-beta-sim";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const MAX = Number.MAX_VALUE;

check("phi valid when chi2 overflows: chiSquare null, phi ~1", () => {
  const r = computePhiBinary({ a: MAX, b: 1, c: 1, d: MAX });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(Math.abs(r.phi - 1) < 1e-12);
  assert.equal(r.chiSquare, null);
  assert.equal(r.n, null);
  assert.ok(JSON.stringify(r.tableData).includes(">1.79e308"));
});

check("phi normal chi2 unchanged", () => {
  const r = computePhiBinary({ a: 30, b: 10, c: 10, d: 30 });
  assert.ok(r.ok && r.chiSquare !== null && Math.abs(r.chiSquare - 20) < 1e-9);
});

check("ss3 ratio null on overflow, log2 survives ~1025", () => {
  const r = computeSokalSneath3({ a: MAX, b: 1, c: 0, d: MAX });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.ss3Ratio, null);
  assert.ok(r.log2MatchRatio !== null && Math.abs(r.log2MatchRatio - 1025) < 0.01, String(r.log2MatchRatio));
});

check("ss3 MAX/1 still finite MAX (sweep198 cr-minor preserved)", () => {
  const r = computeSokalSneath3({ a: MAX, b: 1, c: 0, d: 0 });
  assert.ok(r.ok && r.ss3Ratio === MAX);
});

check("ruzicka exported sums are raw, not scaled", () => {
  const r = computeRuzickaSim({ groupA: [1e200, 1e200], groupB: [1e200, 5e199] });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.sumMin, 1.5e200);
  assert.equal(r.sumMax, 2e200);
  assert.ok(Math.abs(r.similarity - 0.75) < 1e-12);
});

check("ruzicka sums null only past finite range", () => {
  const r = computeRuzickaSim({ groupA: [MAX, MAX], groupB: [MAX, MAX] });
  assert.ok(r.ok && r.sumMin === null && r.sumMax === null && r.similarity === 1);
});

check("steinhaus exported sumMin is raw, not scaled", () => {
  const r = computeSteinhausSim({ groupA: [1e200, 1e200], groupB: [1e200, 5e199] });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.sumMin, 1.5e200);
  const big = computeSteinhausSim({ groupA: [MAX, MAX], groupB: [MAX, MAX] });
  assert.ok(big.ok && big.sumMin === null && big.similarity === 1);
});

check("lennon denom null on overflow, betaSim exact", () => {
  const r = computeLennonBetaSim({ aShared: MAX, bUnique: MAX, cUnique: MAX });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.denom, null);
  assert.ok(Math.abs(r.betaSim - 0.5) < 1e-12);
  assert.ok(JSON.stringify(r.tableData).includes(">1.79e308"));
  const small = computeLennonBetaSim({ aShared: 10, bUnique: 5, cUnique: 3 });
  assert.ok(small.ok && small.denom === 13);
});

check("panels render >1.79e308 for null fields", () => {
  for (const f of ["hamann-sim-calc-panel", "phi-binary-corr-panel", "sokal-sneath3-sim-panel"]) {
    const src = readFileSync(`src/components/${f}.tsx`, "utf8");
    assert.ok(src.includes('">1.79e308"'), `${f} missing overflow label`);
    assert.ok(!src.includes('">1.8e308"'), `${f} false overflow bound (>1.8e308 exceeds max finite ~1.797e308)`);
  }
  const hamann = readFileSync("src/components/hamann-sim-calc-panel.tsx", "utf8");
  assert.ok(!hamann.includes("N={result.n}"), "hamann panel still renders blank N on null");
});


check("CR1023: raw-sum boundary stays finite (ruzicka/steinhaus)", () => {
  const x = MAX * 0.001, y = MAX - x;
  const r = computeRuzickaSim({ groupA: [x, y], groupB: [x, y] });
  assert.ok(r.ok && r.sumMin === MAX && r.sumMax === MAX, JSON.stringify(r));
  const st = computeSteinhausSim({ groupA: [x, y], groupB: [x, y] });
  assert.ok(st.ok && st.sumMin === MAX, JSON.stringify(st));
});

check("CR1023: SS3 half-sum fallback distinguishes genuine overflow", () => {
  const edge = computeSokalSneath3({ a: MAX, b: 2, c: 0, d: MAX });
  assert.ok(edge.ok && edge.ss3Ratio === MAX, JSON.stringify(edge));
  const over = computeSokalSneath3({ a: MAX, b: 1, c: 0, d: MAX });
  assert.ok(over.ok && over.ss3Ratio === null, JSON.stringify(over));
});

console.log(`sweep199 overflow: ${passed} checks`);
