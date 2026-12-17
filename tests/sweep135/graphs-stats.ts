/// <reference types="node" />
// Sweep 135 pins, graphs-stats lane: gamma Wilson–Hilferty constants
// (off-centre probes the sweep-134 x = a+1 pin could not see), gamma Q
// continued-fraction truncation just below the a > 1e8 gate, F CDF
// both-dfs-huge skewness (asymmetric dfs; symmetric cancels it), and
// prettyBreaks degenerate span at −MAX_VALUE (the +MAX pin's mirror).
// Standalone:
//   node --import tsx tests/sweep135/graphs-stats.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
import { ok, strictEqual } from "node:assert/strict";
import {
  centralChiSquareCdf,
  centralFCdf,
  regularizedIncompleteGammaP,
  regularizedIncompleteGammaQ,
} from "../../src/stats/distributions";
import { prettyBreaks } from "../../src/stats/column/frequency-distribution";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const near = (a: number, b: number, tol: number, msg: string) =>
  ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// ── 1: gamma Wilson–Hilferty constants are for the shape, not ν ─────
// Base used the chi-square constants 1 − 2/(9a) / √(2/(9a)) with a the
// gamma shape, shrinking z by ~√2: Q at k = +0.5 read 0.3618 and the
// CDF jumped 0.081 at x = a+√a where the fraction takes over.
check("gamma P/Q at a=1e12, k=±0.5 use shape Wilson–Hilferty constants", () => {
  near(regularizedIncompleteGammaQ(1e12, 1e12 + 5e5), 0.308537450638, 1e-7, "Q(k=+0.5), base 0.3618");
  near(regularizedIncompleteGammaP(1e12, 1e12 - 5e5), 0.308537626765, 1e-7, "P(k=-0.5), base 0.3618");
  // Continuity across the branch boundary x = a+√a (WH below, fraction at).
  const below = regularizedIncompleteGammaQ(1e12, 1e12 + 1e6 - 1);
  const at = regularizedIncompleteGammaQ(1e12, 1e12 + 1e6);
  near(at, 0.158655253926, 1e-7, "Q(k=+1) fraction value");
  near(below, at, 1e-6, "Q continuous at a+√a (base jumped 0.081)");
  // Chi-square CDFs with df > 2e8 inherit P: df=2e12, x half an SD low.
  near(centralChiSquareCdf(2e12 - 1e6, 2e12), 0.308537626765, 1e-7, "chi-square k=-0.5");
  // Controls: centre and ordinary shapes unchanged.
  near(regularizedIncompleteGammaQ(1e12, 1e12 + 1), 0.499999468103, 1e-7, "Q at centre");
  near(regularizedIncompleteGammaQ(1, 2), Math.exp(-2), 1e-12, "Q(1,2) = e^-2");
});

// ── 2: gamma Q fraction cap scales below the a > 1e8 gate ───────────
// Base's fixed 1000-iteration cap truncated just below the gate:
// Q(1e8, 1e8+1) read 0.51468 for a true 0.49995.
check("gamma Q at x=a+1 for a=9e7 and 1e8 converges", () => {
  near(regularizedIncompleteGammaQ(1e8, 1e8 + 1), 0.499946807696, 1e-7, "Q(1e8), base 0.51468");
  near(regularizedIncompleteGammaQ(9e7, 9e7 + 1), 0.499943930388, 1e-7, "Q(9e7), base 0.51163");
  near(regularizedIncompleteGammaP(1e8, 1e8 + 1), 0.500053192304, 1e-7, "P via 1−Q");
  // Control: a shape whose fraction already converged within 1000 steps.
  near(regularizedIncompleteGammaQ(1e6, 1e6 + 1), 0.499468077258, 1e-7, "Q(1e6) unchanged");
});

// ── 3: F CDF both dfs huge keeps the skewness term ──────────────────
// Base dropped the O(df^-1/2) Edgeworth term: asymmetric dfs read
// 0.50002821, 9.4e-6 off and discontinuous at the df1 = 1e8 gate.
check("F CDF asymmetric huge dfs: skewness term, gate continuity", () => {
  near(centralFCdf(1, 100000001, 1e16), 0.500018806319, 1e-7, "df1 just past gate, base 0.50002821");
  near(
    centralFCdf(1, 100000001, 1e16),
    centralFCdf(1, 1e8, 1e16),
    1e-7,
    "continuous with chi-square-limit branch below the gate",
  );
  near(centralFCdf(1, 1e16, 100000001), 0.499981193681, 1e-7, "mirrored asymmetry");
  // Controls: symmetric dfs (skewness cancels) and ordinary dfs unchanged.
  near(centralFCdf(1, 1e16, 1e16), 0.5, 1e-9, "symmetric median");
  near(centralFCdf(Math.exp(2e-8), 1e16, 1e16), 0.8413447460685429, 1e-6, "symmetric +1 SD");
  near(centralFCdf(1, 10, 10), 0.5, 1e-12, "F(1;10,10) = 0.5");
  // Extreme dfs: variance^1.5 underflows — the term must drop, not NaN.
  near(centralFCdf(1, 1e308, 1e308), 0.5, 1e-12, "dfs at 1e308 stay finite");
  strictEqual(centralFCdf(Math.E, 1e308, 1e308), 1, "far tail at 1e308 dfs");
});

// ── 4: prettyBreaks degenerate span at −MAX_VALUE ───────────────────
// Base capped only c + d, so around(−MAX) returned −Infinity as its
// lower break, breaking the finite-breaks invariant.
check("prettyBreaks: degenerate −MAX_VALUE span has finite distinct breaks", () => {
  for (const breaks of [
    prettyBreaks(-Number.MAX_VALUE, -Number.MAX_VALUE, 5),
    prettyBreaks(-Infinity, -Number.MAX_VALUE, 5),
  ]) {
    strictEqual(breaks.length, 2, "two breaks");
    strictEqual(breaks[0], -Number.MAX_VALUE, "lower break capped at −MAX_VALUE");
    ok(breaks[0]! < breaks[1]!, `distinct ascending breaks, got ${breaks}`);
    ok(breaks.every(Number.isFinite), "finite breaks");
  }
  // Control: the +MAX_VALUE mirror from sweep 134 still holds.
  const plus = prettyBreaks(Number.MAX_VALUE, Number.MAX_VALUE, 5);
  ok(plus[0]! < plus[1]! && plus.every(Number.isFinite), `+MAX breaks finite distinct, got ${plus}`);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
