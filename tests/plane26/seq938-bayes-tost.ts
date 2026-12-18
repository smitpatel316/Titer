/// <reference types="node" />
// Pin tests for seq 938: JZS Bayes factors + TOST equivalence on the t tests.
//
// The expected values were re-derived independently of the implementation
// with mpmath at 40-digit precision (Python, 2026-12-17): the JZS BF10 as
// the exact t-mixture ratio of Rouder et al. (2009),
//   BF10 = [∫ (1+gN)^(-1/2) (1 + t²/(ν(1+gN)))^(-(ν+1)/2) π(g) dg]
//          / (1 + t²/ν)^(-(ν+1)/2),   g ~ InvGamma(1/2, r²/2),
// and the TOST tails from the regularized incomplete beta. The two BF
// anchor cases (t=1.5, N=2, df=1 and t=25, N=30, df=29 at r=√2/2) also
// reproduce CurveBook's published mpmath oracle (HauserGroup/curvebook
// crates/stats/tests/oracles/bayes_jzs.json @ 2650034f: 0.891287699519621
// and ln BF10 41.4414145295011) to every printed digit — the values below
// are the lane's own mpmath derivation, not a copy of that fixture. No
// Rscript/BayesFactor was available in the lane environment, so the
// R-package cross-check is the mpmath derivation plus that agreement.
// Run: `node --import tsx tests/plane26/seq938-bayes-tost.ts`.
import { ok, strictEqual } from "node:assert/strict";
import {
  JZS_DEFAULT_PRIOR_SCALE_R,
  JZS_ROBUSTNESS_GRID_R,
  bayesTostParamError,
  contrastSe,
  jzsBayesFactor,
  jzsRobustnessCurve,
  tostEquivalence,
} from "../../src/stats/bayes-tost";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { oneSampleTSpec } from "../../src/stats/column/one-sample-t";

const SQRT1_2 = Math.SQRT1_2;
const close = (actual: number, expected: number, tol: number) =>
  Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));

strictEqual(JZS_DEFAULT_PRIOR_SCALE_R, SQRT1_2, "default prior scale is √2/2");
strictEqual(JZS_ROBUSTNESS_GRID_R.length, 12, "robustness grid has 12 points");
strictEqual(JZS_ROBUSTNESS_GRID_R[0], 0.1, "robustness grid starts at 0.1");
strictEqual(JZS_ROBUSTNESS_GRID_R[11], 2.0, "robustness grid ends at 2.0");

// ── JZS known answers (mpmath 40-digit, tol 1e-9 relative) ────────────────
const bfCases: [string, number, number, number, number, number][] = [
  // name, t, N_eff, df, r, BF10
  ["small_df", 1.5, 2, 1, SQRT1_2, 0.89128769951962104],
  ["one_sample", 2.228, 11, 10, SQRT1_2, 1.7070915239836767],
  ["paired_small", 0.5, 20, 19, SQRT1_2, 0.25998263524725196],
  ["pooled", 3.0, 12.5, 23, SQRT1_2, 7.4057057004806699],
  ["pooled_wide", 3.0, 12.5, 23, 1, 7.0283275100019182],
  ["pooled_narrow", 3.0, 12.5, 23, 0.1, 3.3093324431529703],
  ["t0", 0, 18, 10, SQRT1_2, 0.24302789671112433],
  ["neg_t", -2.0, 15, 14, SQRT1_2, 1.2529543899148002],
];
for (const [name, t, n, df, r, expected] of bfCases) {
  const bf = jzsBayesFactor(t, n, df, r);
  ok(bf !== null, `${name}: BF computed`);
  ok(close(bf.bf10, expected, 1e-9), `${name}: BF10 ${bf.bf10} ≈ ${expected}`);
  ok(close(bf.bf01 * bf.bf10, 1, 1e-12), `${name}: BF01 = 1/BF10`);
  ok(close(bf.log10Bf10 * Math.LN10, bf.logBf10, 1e-12), `${name}: log10 consistent`);
}
// The big-t anchor: BF10 overflows a double's comfortable range in log10
// terms but ln BF10 stays finite and exact.
const bigT = jzsBayesFactor(25, 30, 29, SQRT1_2);
ok(bigT !== null && close(bigT.logBf10, 41.441414529501104, 1e-9), `big_t: ln BF10 ${bigT?.logBf10}`);
ok(bigT !== null && close(bigT.bf10, 9.9489592588797153e17, 1e-9), `big_t: BF10 ${bigT?.bf10}`);

// Robustness curve: 12 points on the default, the selected r joins off-grid.
const curve = jzsRobustnessCurve(3, 12.5, 23, SQRT1_2);
strictEqual(curve.length, 12, "curve on the default r has 12 points");
ok(close(curve[4].bf10, 7.4057057004806699, 1e-9), "curve reproduces the √2/2 pooled BF10");
const curveOff = jzsRobustnessCurve(3, 12.5, 23, 0.9);
strictEqual(curveOff.length, 13, "off-grid selected r adds a 13th point");
ok(curveOff.some((pt) => pt.priorScaleR === 0.9), "curve carries the selected r");
ok(
  curveOff.every((pt, i) => i === 0 || pt.priorScaleR > curveOff[i - 1].priorScaleR),
  "curve is sorted by r",
);

// Domain refusals and the r → 0 limit (BF10 → 1).
strictEqual(jzsBayesFactor(Number.NaN, 10, 9, 1), null, "NaN t refused");
strictEqual(jzsBayesFactor(2, 0, 9, 1), null, "effectiveN 0 refused");
strictEqual(jzsBayesFactor(2, 10, 0.5, 1), null, "df < 1 refused");
strictEqual(jzsBayesFactor(2, 10, 9, 0), null, "r 0 refused");
strictEqual(jzsBayesFactor(2, 10, 9, -1), null, "negative r refused");
for (const t of [0, 2]) {
  const tiny = jzsBayesFactor(t, 18, 10, 1e-8);
  ok(tiny !== null && Math.abs(tiny.bf10 - 1) < 1e-6, `r→0: BF10 → 1 at t=${t} (got ${tiny?.bf10})`);
}

// ── TOST known answers (mpmath incomplete-beta tails, tol 1e-9) ───────────
const tostCases: {
  name: string;
  estimate: number;
  se: number;
  df: number;
  lower: number;
  upper: number;
  tLower: number;
  pLower: number;
  tUpper: number;
  pUpper: number;
  ciLo: number;
  ciHi: number;
  decision: string;
}[] = [
  {
    name: "equivalent", estimate: 0.1, se: 0.2, df: 18, lower: -0.5, upper: 0.5,
    tLower: 3, pLower: 0.0038427060701571583, tUpper: -2, pUpper: 0.030410732834666263,
    ciLo: -0.24681272132350775, ciHi: 0.44681272132350775, decision: "equivalent",
  },
  {
    name: "inconclusive", estimate: 0.3, se: 0.25, df: 18, lower: -0.5, upper: 0.5,
    tLower: 3.2, pLower: 0.0024812449980036304, tUpper: -0.8, pUpper: 0.21707125884647513,
    ciLo: -0.13351590165438469, ciHi: 0.7335159016543831, decision: "inconclusive",
  },
  {
    name: "not_equiv", estimate: 1.2, se: 0.2, df: 18, lower: -0.5, upper: 0.5,
    tLower: 8.5, pLower: 5.1134087034539587e-8, tUpper: 3.5, pUpper: 0.99872163631661426,
    ciLo: 0.85318727867649225, ciHi: 1.5468127213235078, decision: "not-equivalent",
  },
  {
    name: "one_sample", estimate: 0.8, se: 0.4, df: 9, lower: -1, upper: 2,
    tLower: 4.5, pLower: 0.00074447470770586561, tUpper: -3, pUpper: 0.0074781819552071074,
    ciLo: 0.066754826937505133, ciHi: 1.5332451730624949, decision: "equivalent",
  },
];
for (const c of tostCases) {
  const r = tostEquivalence({
    estimate: c.estimate, se: c.se, df: c.df, lower: c.lower, upper: c.upper, alpha: 0.05,
  });
  ok(r !== null, `${c.name}: TOST computed`);
  ok(close(r.tLower, c.tLower, 1e-12), `${c.name}: t_lower`);
  ok(close(r.tUpper, c.tUpper, 1e-12), `${c.name}: t_upper`);
  ok(close(r.pLower, c.pLower, 1e-9), `${c.name}: p_lower ${r.pLower} ≈ ${c.pLower}`);
  ok(close(r.pUpper, c.pUpper, 1e-9), `${c.name}: p_upper ${r.pUpper} ≈ ${c.pUpper}`);
  ok(close(r.pTost, Math.max(c.pLower, c.pUpper), 1e-12), `${c.name}: p_tost = max`);
  ok(close(r.ciLo, c.ciLo, 1e-9) && close(r.ciHi, c.ciHi, 1e-9), `${c.name}: 90% CI`);
  strictEqual(r.ciPercent, 90, `${c.name}: alpha 0.05 → 90% CI`);
  strictEqual(r.decision, c.decision, `${c.name}: verdict ${r.decision}`);
  // CI-inclusion equivalence: equivalent ⇔ 90% CI inside the bounds.
  strictEqual(
    r.equivalent,
    r.ciLo >= c.lower && r.ciHi <= c.upper,
    `${c.name}: verdict matches CI inclusion`,
  );
}
strictEqual(tostEquivalence({ estimate: 0, se: 0, df: 18, lower: -0.5, upper: 0.5, alpha: 0.05 }), null, "se 0 refused");
strictEqual(tostEquivalence({ estimate: 0, se: 1, df: 18, lower: 0.5, upper: -0.5, alpha: 0.05 }), null, "reversed bounds refused");
strictEqual(tostEquivalence({ estimate: 0, se: 1, df: 18, lower: -0.5, upper: 0.5, alpha: 0.5 }), null, "alpha 0.5 refused");

// ── Parameter validation (the specs' check path) ───────────────────────────
strictEqual(bayesTostParamError({}), undefined, "no extras: valid");
strictEqual(bayesTostParamError({ bayesPriorScaleR: 0 }), "The Bayes factor prior scale r must be a number above 0.", "r 0 named");
ok(bayesTostParamError({ equivalenceLower: 0 })?.includes("both"), "lone bound named");
ok(bayesTostParamError({ equivalenceLower: 1, equivalenceUpper: -1 })?.includes("below"), "reversed bounds named");
ok(bayesTostParamError({ equivalenceLower: -1, equivalenceUpper: 1, equivalenceAlpha: 0.6 })?.includes("alpha"), "alpha named");

// ── Spec wiring: rows() carries the extras only where they belong ──────────
const desc = (name: string, n: number) => ({
  name, mean: 0, sd: null, sem: null, median: null, n,
});
const pooledV: Record<string, number | null> = {
  t: 3, df: 23, p: 0.006, md: 1.5, ci_lo: 0.46, ci_hi: 2.54, r2: 0.28,
  d: 1.2, g: 1.16, gl: 1.1, dLo: 0.4, dHi: 2, gLo: 0.38, gHi: 1.94, glLo: 0.32, glHi: 1.6,
  F: 1.3, Fdfn: 24, Fdfd: 24, Fp: 0.5, Finf: null,
};
const basePooled = {
  paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" as const,
};
const pooledRows = compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
  ...basePooled, bayesFactor: true,
});
const bfRow = pooledRows.find((r) => r.label.startsWith("Bayes factor BF10"));
ok(bfRow !== undefined, "pooled Student: BF10 row present");
const pooledBF = jzsBayesFactor(3, 12.5, 23, SQRT1_2);
ok(bfRow && pooledBF && close(bfRow.value ?? Number.NaN, pooledBF.bf10, 1e-12), "pooled BF10 uses N_eff = n1·n2/(n1+n2)");
strictEqual(
  pooledRows.filter((r) => r.label.includes("robustness")).length,
  12,
  "pooled: 12 robustness rows",
);
ok(
  compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], basePooled).every(
    (r) => !r.label.includes("Bayes factor"),
  ),
  "pooled without the ask: no BF rows",
);
ok(
  compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
    ...basePooled, equalVariance: false, bayesFactor: true,
  }).every((r) => !r.label.includes("Bayes factor")),
  "Welch: no BF rows (no standard JZS form)",
);
ok(
  compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
    ...basePooled, tails: "greater" as const, bayesFactor: true,
  }).every((r) => !r.label.includes("Bayes factor")),
  "one-tailed: no BF rows (JZS here is two-sided)",
);

// TOST through the spec: estimate 1.5, se = 1.5/3 = 0.5, df 23.
const tostSpecRows = compareTwoGroupsSpec.rows!(pooledV, [desc("A", 25), desc("B", 25)], {
  ...basePooled, equivalenceLower: 0, equivalenceUpper: 3,
});
const tostP = tostSpecRows.find((r) => r.label === "TOST equivalence P value");
const expectTost = tostEquivalence({ estimate: 1.5, se: 0.5, df: 23, lower: 0, upper: 3, alpha: 0.05 });
ok(tostP !== undefined && expectTost && close(tostP.value ?? Number.NaN, expectTost.pTost, 1e-12), "spec TOST P matches the direct computation");
ok(tostSpecRows.some((r) => r.label.startsWith("TOST verdict:")), "spec carries the TOST verdict row");

// One-sample: per-column prefix + N_eff = n.
const oneRows = oneSampleTSpec.rows!(
  { t0: 2.228, df0: 10, p0: 0.05, md0: 0.67, ci_lo0: 0.01, ci_hi0: 1.33, d0: 0.67, g0: 0.65, dLo0: 0.01, dHi0: 1.33, gLo0: 0.01, gHi0: 1.29 },
  [desc("S", 11)],
  { hypotheticalValue: 0, tails: "two-sided", gaussian: true, bayesFactor: true },
);
const oneBf = oneRows.find((r) => r.label === "S — Bayes factor BF10 (JZS, r = 0.7071)");
ok(oneBf !== undefined, "one-sample: prefixed BF10 row present");
ok(
  oneBf && close(oneBf.value ?? Number.NaN, 1.7070915239836767, 1e-9),
  "one-sample BF10 matches the mpmath pin at N = 11",
);

// contrastSe: estimate/t first, CI width at t = 0.
ok(close(contrastSe(1.5, 3, 23, 0.46, 2.54) ?? Number.NaN, 0.5, 1e-12), "SE from estimate/t");
const seAtZero = contrastSe(0, 0, 10, -1.115, 1.115);
ok(seAtZero !== null && close(seAtZero, 0.5, 1e-3), "SE from CI width when t = 0");
strictEqual(contrastSe(0, 0, 10, null, null), null, "no route to an SE: null");

console.log("seq938-bayes-tost: all pins passed");
