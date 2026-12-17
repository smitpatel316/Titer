/// <reference types="node" />
// Lane D (stats/tables/store/undo/search) pins, Round 19.
// Run: node --import tsx tests/plane19/d.ts
// FIX pins FAIL on origin/main (83f3fc1e), PASS on this head; CONTROL pins
// (ordinary inputs) pass on both, witnessing bit-identical ordinary paths.
// Round-20 union onto a5307ccc (2.6.5): re-run vs the NEW base gives
// 15 passed / 15 failed — section 4 below already passes on a5307ccc via
// #284's Edgeworth centralTCdf (df > 1e8, shipped in 2.6.5), so those five
// checks are labelled [#284] and now witness the union keeping #284's
// branch; the other 15 FIX pins (beta/gamma/chiQ/F) still fail on the new
// base and pass on this head (30/30). Expectations are unchanged.
//
// Scope: src/stats/distributions.ts huge-shape/huge-df edges the sweep-133
// stats lane (#299, still open) does not touch — it owns proportion-ci's
// Clopper–Pearson skewed shapes, frequency extremes, and linear-regression
// weights. Here:
//  1. regularizedIncompleteBeta at large shapes: the betacf cap of 200
//     iterations truncated into wrong (even negative) probabilities, and
//     the Lanczos log-beta difference cancels away past a+b ~ 1e8.
//  2. regularizedIncompleteGammaP series cap of 1000 terms: chi-square CDF
//     read 0.34 for a true ~0.500 at shape 1e6 (needs ~7√a terms).
//  3. bisectQuantile's absolute 1e12 bracket stub: every chi-square
//     quantile with df ≳ 5e11 (and extreme-p F/t quantiles) returned the
//     bracket end itself — a value whose CDF is 1, not p.
//  4. centralTCdf at huge df: x = df/(df+t²) rounds to 1 and the tail
//     mass it needs is lost (F(1.96,1e12) read 0.9750059; F(·,1e308) 0.5).
//  5. centralFCdf past num/df2 > 2^53: the beta argument rounds to 1 and
//     the CDF reads exactly 1 at every larger x (F quantile stalls).
//  6. betacf factor overflow past shape ~1e150 ((a+m)(qab+m) → Infinity →
//     NaN probabilities at df ~ 1e308).
// Oracles are independent of the code under test: symmetry (I½(a,a)=½),
// the Edgeworth mean-value P(a,a) ≈ ½ + (2/√a)·φ(0)/6, Wilson–Hilferty
// chi-square quantiles, the corrected-normal t limit
// Φ(t) − φ(t)(t³+t)/(4df), and tan(πp/2)² for F(1,1).
import { ok } from "node:assert/strict";

import {
  centralChiSquareCdf,
  centralChiSquareQuantile,
  centralFCdf,
  centralFQuantile,
  centralTCdf,
  centralTQuantile,
  normalCdf,
  regularizedIncompleteBeta,
  regularizedIncompleteGammaP,
} from "../../src/stats/distributions";

let passed = 0;
let failed = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const runs: Promise<void>[] = [];
const run = (name: string, fn: () => void | Promise<void>) => {
  runs.push((async () => {
    try {
      await fn();
    } catch (e) {
      failed++;
      console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  })());
};
const near = (got: number, want: number, tol: number) => Math.abs(got - want) < tol;
const phi0over6 = 1 / Math.sqrt(2 * Math.PI) / 6; // φ(0)/6 ≈ 0.06649038

// --- 1. Incomplete beta at large shapes (symmetry oracle I½(a,a) = ½) -----
run("beta-large-shapes", () => {
  for (const a of [1e6, 1e7, 1e8]) {
    const v = regularizedIncompleteBeta(0.5, a, a);
    check(`beta: I(0.5,${a},${a}) = 0.5`, near(v, 0.5, 1e-6), `got ${v}`);
  }
  const big = regularizedIncompleteBeta(0.5, 1e10, 1e10);
  check("beta: I(0.5,1e10,1e10) in [0,1] and near 0.5", big >= 0 && big <= 1 && near(big, 0.5, 1e-3), `got ${big}`);
  const skew = regularizedIncompleteBeta(0.5, 1e8, 0.5);
  check("beta: I(0.5,1e8,0.5) ~ 0 (far left of mean)", skew >= 0 && skew < 1e-6, `got ${skew}`);
});

// --- 2. Incomplete gamma / chi-square CDF at large shape ------------------
run("gamma-large-shape", () => {
  // Edgeworth: P(a,a) = ½ + (2/√a)·φ(0)/6 + O(1/a) — independent oracle.
  for (const a of [1e6, 1e8]) {
    const want = 0.5 + (2 / Math.sqrt(a)) * phi0over6;
    const got = regularizedIncompleteGammaP(a, a);
    check(`gamma: P(${a},${a}) at Edgeworth value`, near(got, want, 1e-6), `got ${got}, want ${want}`);
  }
  const chi = centralChiSquareCdf(1e6, 1e6);
  const wantChi = 0.5 + (2 / Math.sqrt(5e5)) * phi0over6;
  check("gamma: chiCdf(1e6,1e6) at Edgeworth value", near(chi, wantChi, 1e-6), `got ${chi}, want ${wantChi}`);
  // Wilson–Hilferty branch (a > 1e8): WH itself errs ~4e-6 in probability
  // at this shape, so compare against Edgeworth with a looser tol.
  const a = 2e8;
  const wh = regularizedIncompleteGammaP(a, a);
  const wantWh = 0.5 + (2 / Math.sqrt(a)) * phi0over6;
  check("gamma: P(2e8,2e8) at Edgeworth value (WH branch)", near(wh, wantWh, 2e-5), `got ${wh}, want ${wantWh}`);
});

// --- 3. Chi-square quantiles past the old 1e12 bracket stub ---------------
run("chi-quantile-huge-df", () => {
  const z = 1.6448536269514722; // Φ⁻¹(0.95)
  for (const df of [5e11, 1e12]) {
    const wh = df * (1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df))) ** 3;
    const q = centralChiSquareQuantile(0.95, df);
    check(`chiQ: df=${df} matches Wilson–Hilferty`, Math.abs(q / wh - 1) < 1e-6, `got ${q}, WH ${wh}`);
    const back = centralChiSquareCdf(q, df);
    check(`chiQ: cdf(quantile)=0.95 at df=${df}`, near(back, 0.95, 1e-6), `got ${back}`);
  }
});

// --- 4. t CDF/quantile at huge df (corrected-normal oracle) ---------------
// [#284] Round-20 union: all five pass on the new base a5307ccc already
// (#284 Edgeworth centralTCdf, df > 1e8); kept as regression witnesses
// that the union does not displace that branch with #303's complement.
run("t-huge-df", () => {
  const t = 1.96;
  const pdf = Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  for (const df of [1e12, 1e14]) {
    const want = normalCdf(t) - (pdf * (t ** 3 + t)) / (4 * df);
    const got = centralTCdf(t, df);
    check(`tCdf: F(1.96,${df}) at corrected-normal value [#284]`, near(got, want, 1e-9), `got ${got}, want ${want}`);
  }
  const inf = centralTCdf(t, 1e308);
  check("tCdf: F(1.96,1e308) = Φ(1.96) [#284]", near(inf, normalCdf(t), 1e-9), `got ${inf}`);
  const q = centralTQuantile(0.975, 1e308);
  check("tQuantile: q(0.975,1e308) = normal quantile [#284]", near(q, 1.9599639845401642, 1e-6), `got ${q}`);
  const neg = centralTCdf(-t, 1e12);
  check("tCdf: F(−1.96,1e12) symmetric tail [#284]", near(neg, 1 - centralTCdf(t, 1e12), 1e-12), `got ${neg}`);
});

// --- 5. F CDF/quantile in the far tail ------------------------------------
run("f-far-tail", () => {
  // F(1,1) CDF is (2/π)·arctan(√x); at x=1e25 the tail is ~6.4e-14, which
  // the old argument rounding flattened to exactly 1.
  const x = 1e25;
  const cdf = centralFCdf(x, 1, 1);
  const want = (2 / Math.PI) * Math.atan(Math.sqrt(x));
  check("fCdf: F(1e25,1,1) below 1 at arctan value", cdf < 1 && near(cdf, want, 1e-12), `got ${cdf}, want ${want}`);
  const p = 1 - 1e-13;
  const q = centralFQuantile(p, 1, 1);
  const tan = Math.tan((Math.PI * p) / 2) ** 2;
  check("fQuantile: q(1−1e-13,1,1) = tan²(πp/2)", Math.abs(q / tan - 1) < 1e-2, `got ${q}, want ${tan}`);
  check("fQuantile: cdf(quantile)=p at extreme p", near(centralFCdf(q, 1, 1), p, 1e-9), `q=${q}`);
});

// --- 6. Ordinary controls (pass on base and head; bit-identical paths) ----
run("controls", () => {
  check("control: I(0.5,2,3) = 0.6875", near(regularizedIncompleteBeta(0.5, 2, 3), 0.6875, 1e-12));
  check("control: I(0.5,10,10) = 0.5", near(regularizedIncompleteBeta(0.5, 10, 10), 0.5, 1e-12));
  check("control: P(1,1) = 1−1/e", near(regularizedIncompleteGammaP(1, 1), 1 - 1 / Math.E, 1e-12));
  check("control: Φ(1.96)", near(normalCdf(1.96), 0.9750021048517798, 1e-12));
  check("control: t quantile (0.975,10)", near(centralTQuantile(0.975, 10), 2.2281388519649385, 1e-9));
  check("control: chi-square quantile (0.95,10)", near(centralChiSquareQuantile(0.95, 10), 18.307038053275146, 1e-9));
  check("control: F quantile (0.95,1,1)", near(centralFQuantile(0.95, 1, 1), 161.44763879758762, 1e-9));
  check("control: tCdf(1.96,10) below Φ(1.96)", centralTCdf(1.96, 10) < normalCdf(1.96) && centralTCdf(1.96, 10) > 0.96);
  check("control: chiCdf(18.307038053275146,10) = 0.95", near(centralChiSquareCdf(18.307038053275146, 10), 0.95, 1e-9));
});

await Promise.all(runs);
console.log(`\nplane19/d: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
