// JZS Bayes factors for Student t tests and TOST equivalence tests (seq 938):
// pure TypeScript, computed from the t statistic, degrees of freedom and
// sample sizes the column runners already return — no R round-trip.
//
// The mathematics follows CurveBook's `crates/stats/src/two_group/bayes.rs`
// (JZS Bayes factor) and `parametric_tost.rs` (TOST contrast) at commit
// 2650034f6958b9b08a3a6e4e260a98bdd3bf1c8d of HauserGroup/curvebook, ported
// from Rust to TypeScript under the MIT license (elected from that project's
// MIT OR Apache-2.0 dual license). The adaptive Gauss–Kronrod quadrature is
// reimplemented as adaptive Simpson; the log-space integrand, its
// u-substitution and the scale centering are the upstream algorithm's.
//
// Copyright (c) 2026 CurveBook contributors
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the "Software"),
// to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense,
// and/or sell copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following condition: the
// above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// References: Rouder, Speckman, Sun, Morey & Iverson (2009), "Bayesian t
// tests for accepting and rejecting the null hypothesis", Psychonomic
// Bulletin & Review 16(2):225–237; Jeffreys (1961), Theory of Probability
// (3rd ed.); Ly, Verhagen & Wagenmakers (2016), Journal of Mathematical
// Psychology 72:19–32; Schuirmann (1987), J. Pharmacokin. Biopharm.
// 15(6):657–680 (TOST); Lakens (2017), Soc. Psych. Personal. Sci.
// 8(4):355–362.
import { centralTCdf, centralTQuantile, noncentralTCdf } from "./distributions";
import type { StatRow } from "./types";

/** Default (Morey & Rouder "medium") JZS Cauchy prior scale. */
export const JZS_DEFAULT_PRIOR_SCALE_R = Math.SQRT1_2;

/** Prior scales of the robustness curve, spanning r in [0.1, 2.0]. */
export const JZS_ROBUSTNESS_GRID_R: readonly number[] = [
  0.1, 0.2, 0.35, 0.5, Math.SQRT1_2, 0.85, 1.0, 1.2, Math.SQRT2, 1.6, 1.8, 2.0,
];

/**
 * The named Cauchy prior scales the wizard offers (plane 31 lane F):
 * Morey & Rouder's narrow/medium/wide/ultrawide ladder, medium first
 * because a choice's first option is the wizard's default. `custom`
 * carries no scale of its own — the entered r stands.
 */
export const JZS_PRIOR_PRESETS: readonly { id: string; label: string; priorScaleR?: number }[] = [
  { id: "medium", label: "Medium — r = √2/2 ≈ 0.7071 (recommended)", priorScaleR: Math.SQRT1_2 },
  { id: "narrow", label: "Narrow — r = √2/4 ≈ 0.3536", priorScaleR: Math.SQRT2 / 4 },
  { id: "wide", label: "Wide — r = 1", priorScaleR: 1 },
  { id: "ultrawide", label: "Ultrawide — r = √2 ≈ 1.4142", priorScaleR: Math.SQRT2 },
  { id: "custom", label: "Custom — enter a prior scale" },
];

/**
 * The prior scale a wizard preset answer stands for. A named preset wins
 * over any stale custom entry (pick custom, type, go Back, pick wide);
 * custom, an unknown id, or a legacy answer carrying only the entered r
 * resolves to that r, falling back to the medium default when neither
 * stands — never undefined, never a non-positive invention: an entered
 * r the validator already refused is the caller's to re-ask.
 */
export function bayesPriorScaleForPreset(preset: unknown, customR?: number): number {
  const named = JZS_PRIOR_PRESETS.find((p) => p.id === preset && p.priorScaleR !== undefined);
  if (named) return named.priorScaleR as number;
  return customR !== undefined && Number.isFinite(customR) && customR > 0 ? customR : JZS_DEFAULT_PRIOR_SCALE_R;
}

/** The preset id a stored prior scale came from, or "custom" off-ladder. */
export function bayesPresetForScale(r: number): string {
  const named = JZS_PRIOR_PRESETS.find(
    (p) => p.priorScaleR !== undefined && Number.isFinite(r) && Math.abs(p.priorScaleR - r) <= 1e-12 * Math.max(1, r),
  );
  return named?.id ?? "custom";
}

/** The usual TOST level: two one-sided tests at α, i.e. a (1 − 2α) CI. */
export const TOST_DEFAULT_ALPHA = 0.05;

/** A malformed Bayes/TOST parameter block, said plainly (both t-test specs). */
export function bayesTostParamError(p: {
  bayesPriorScaleR?: number;
  equivalenceLower?: number;
  equivalenceUpper?: number;
  equivalenceAlpha?: number;
  equivalenceScale?: string;
}): string | undefined {
  if (p.equivalenceScale !== undefined && p.equivalenceScale !== "raw" && p.equivalenceScale !== "standardized")
    return 'The equivalence scale must be "raw" or "standardized".';
  if (
    p.bayesPriorScaleR !== undefined &&
    (!Number.isFinite(p.bayesPriorScaleR) || p.bayesPriorScaleR <= 0)
  )
    return "The Bayes factor prior scale r must be a number above 0.";
  const { equivalenceLower: lo, equivalenceUpper: hi, equivalenceAlpha: alpha } = p;
  if ((lo === undefined) !== (hi === undefined))
    return "Equivalence bounds need both a lower and an upper bound.";
  if (lo !== undefined && hi !== undefined && (!Number.isFinite(lo) || !Number.isFinite(hi) || !(lo < hi)))
    return "The equivalence bounds must be finite numbers, with the lower bound below the upper bound.";
  if (alpha !== undefined && (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5))
    return "The equivalence alpha must be between 0 and 0.5 (0.05 is the standard level).";
  return undefined;
}

/** Whether the caller asked for equivalence bounds at all. */
export const hasEquivalenceBounds = (p: {
  equivalenceLower?: number;
  equivalenceUpper?: number;
}): p is { equivalenceLower: number; equivalenceUpper: number } =>
  p.equivalenceLower !== undefined && p.equivalenceUpper !== undefined;

export interface JzsBayesFactorResult {
  /** BF10: evidence for the alternative over the null. */
  bf10: number;
  /** BF01 = 1/BF10: evidence for the null over the alternative. */
  bf01: number;
  /** ln(BF10), evaluated in log space (finite even when bf10 overflows). */
  logBf10: number;
  /** log10(BF10). */
  log10Bf10: number;
  priorScaleR: number;
  effectiveN: number;
  df: number;
}

export interface JzsRobustnessPoint {
  priorScaleR: number;
  bf10: number;
  bf01: number;
  log10Bf10: number;
}

const clampOrLo = (x: number, lo: number, hi: number) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo);

/** ln(1 + q²) from ln q, without squaring overflow (upstream `ln_1p_sq_from_log`). */
function ln1pSqFromLog(lnQ: number): number {
  if (lnQ < -16) return lnQ < -372 ? 0 : Math.exp(2 * lnQ);
  if (lnQ < 345) {
    const q = Math.exp(lnQ);
    return Math.log1p(q * q);
  }
  return 2 * lnQ;
}

/** ln of the Bayes-factor integrand at u in (0, 1), with g = r²κ(1−u²)/u²
 *  (upstream `log_integrand`): the likelihood-ratio factor is evaluated
 *  entirely in log space so extreme r never overflows an intermediate. */
function logIntegrand(u: number, kappa: number, absT: number, effectiveN: number, df: number, r: number): number {
  if (!(u > 0 && u < 1)) return -Infinity;
  const s = (1 - u) * (1 + u);
  if (s <= 0) return -Infinity;
  const lnU = Math.log(u);
  const lnS = Math.log(s);
  const lnKappa = Math.log(kappa);
  const lnSqrtTerm = 0.5 * (Math.log(effectiveN) + lnS + lnKappa) + Math.log(r);
  if (!Number.isFinite(lnSqrtTerm)) return -Infinity;
  const lnH = lnU >= lnSqrtTerm ? lnU + corr(lnSqrtTerm - lnU) : lnSqrtTerm + corr(lnU - lnSqrtTerm);
  const lnUOverH = lnU - lnH;
  const halfNuPlus1 = 0.5 * (df + 1);
  let logNullVsAlt = 0;
  if (absT !== 0) {
    const lnQ0 = Math.log(absT) - 0.5 * Math.log(df);
    logNullVsAlt = halfNuPlus1 * (ln1pSqFromLog(lnQ0) - ln1pSqFromLog(lnQ0 + lnUOverH));
  }
  const priorExp = (-0.5 * u * u) / (kappa * s);
  if (!Number.isFinite(priorExp)) return -Infinity;
  return Math.LN2 + lnUOverH - 0.5 * lnKappa - 1.5 * lnS - 0.5 * Math.log(2 * Math.PI) + priorExp + logNullVsAlt;
}

/** ½·ln(1 + exp(2d)) for d ≤ 0 — the log-sum-exp correction in `logIntegrand`. */
function corr(d: number): number {
  const diff = 2 * d;
  return diff < -745 ? 0 : 0.5 * Math.log1p(Math.exp(diff));
}

/** Re-centre κ once so the integrand's mode sits near u = 1/√2 (upstream). */
function refineScaleCenter(kappaInit: number, absT: number, effectiveN: number, df: number, r: number): number {
  const steps = 32;
  let bestU = Math.SQRT1_2;
  let bestVal = -Infinity;
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const val = logIntegrand(u, kappaInit, absT, effectiveN, df, r);
    if (Number.isFinite(val) && val > bestVal) {
      bestVal = val;
      bestU = u;
    }
  }
  const s = (1 - bestU) * (1 + bestU);
  const recentered = (kappaInit * s) / (bestU * bestU);
  return Number.isFinite(recentered) && recentered > 0 ? clampOrLo(recentered, 1e-12, 1e150) : kappaInit;
}

/** The integrand's log maximum on [0, 1): coarse scan + golden section (upstream). */
function findLogIntegrandMax(kappa: number, absT: number, effectiveN: number, df: number, r: number): number {
  const scanN = 64;
  let bestI = scanN / 2;
  let bestVal = -Infinity;
  for (let i = 0; i < scanN; i++) {
    const val = logIntegrand(i / scanN, kappa, absT, effectiveN, df, r);
    if (Number.isFinite(val) && val > bestVal) {
      bestVal = val;
      bestI = i;
    }
  }
  let lo = bestI > 0 ? (bestI - 1) / scanN : 0;
  let hi = bestI + 1 < scanN ? (bestI + 1) / scanN : 1 - 1e-12;
  const invPhi = 0.5 * (Math.sqrt(5) - 1);
  let x1 = hi - invPhi * (hi - lo);
  let x2 = lo + invPhi * (hi - lo);
  let f1 = logIntegrand(x1, kappa, absT, effectiveN, df, r);
  let f2 = logIntegrand(x2, kappa, absT, effectiveN, df, r);
  for (let i = 0; i < 32; i++) {
    if (f1 < f2) {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + invPhi * (hi - lo);
      f2 = logIntegrand(x2, kappa, absT, effectiveN, df, r);
    } else {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - invPhi * (hi - lo);
      f1 = logIntegrand(x1, kappa, absT, effectiveN, df, r);
    }
  }
  return Math.max(bestVal, f1, f2, logIntegrand(0.5 * (lo + hi), kappa, absT, effectiveN, df, r));
}

type Integrand = (u: number) => number;

/** Adaptive Simpson on [a, b] (the upstream Gauss–Kronrod replacement). */
function integrateAdaptiveSimpson(f: Integrand, a: number, b: number, tol: number, maxDepth: number): number {
  const fa = f(a);
  const fb = f(b);
  const m = 0.5 * (a + b);
  const fm = f(m);
  const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
  const step = (lo: number, hi: number, flo: number, fhi: number, fmid: number, wholeEst: number, eps: number, depth: number): number => {
    const mid = 0.5 * (lo + hi);
    const leftMid = 0.5 * (lo + mid);
    const rightMid = 0.5 * (mid + hi);
    const flm = f(leftMid);
    const frm = f(rightMid);
    const left = ((mid - lo) / 6) * (flo + 4 * flm + fmid);
    const right = ((hi - mid) / 6) * (fmid + 4 * frm + fhi);
    const delta = left + right - wholeEst;
    if (depth <= 0 || Math.abs(delta) <= 15 * eps) return left + right + delta / 15;
    return (
      step(lo, mid, flo, fmid, flm, left, eps / 2, depth - 1) +
      step(mid, hi, fmid, fhi, frm, right, eps / 2, depth - 1)
    );
  };
  return step(a, b, fa, fb, fm, whole, tol, maxDepth);
}

/**
 * The default two-sided JZS Bayes factor from a Student t statistic
 * (Rouder et al. 2009): null result for inputs outside the domain
 * (non-finite t, effectiveN ≤ 0, df < 1, r ≤ 0) — the specs validate the
 * prior scale up front and simply omit the rows otherwise.
 */
export function jzsBayesFactor(
  t: number,
  effectiveN: number,
  df: number,
  priorScaleR: number,
): JzsBayesFactorResult | null {
  if (!Number.isFinite(t)) return null;
  if (!Number.isFinite(effectiveN) || effectiveN <= 0) return null;
  if (!Number.isFinite(df) || df < 1) return null;
  if (!Number.isFinite(priorScaleR) || priorScaleR <= 0) return null;

  const absT = Math.abs(t);
  let kappaLik = 2 / 3;
  if (absT > 0) {
    const lnRatio = Math.log(absT) - 0.5 * Math.log(effectiveN) - Math.log(priorScaleR);
    kappaLik = lnRatio >= 172 ? 1e150 : lnRatio <= -172 ? 2 / 3 : clampOrLo(Math.exp(2 * lnRatio), 2 / 3, 1e150);
  }
  let kappaInit = 2 / 3;
  let bestInitVal = logIntegrand(Math.SQRT1_2, kappaInit, absT, effectiveN, df, priorScaleR);
  for (const cand of [kappaLik, Math.sqrt(kappaLik * (2 / 3))]) {
    if (Number.isFinite(cand) && cand > 0) {
      const v = logIntegrand(Math.SQRT1_2, cand, absT, effectiveN, df, priorScaleR);
      if (Number.isFinite(v) && v > bestInitVal) {
        bestInitVal = v;
        kappaInit = cand;
      }
    }
  }
  const kappa = refineScaleCenter(kappaInit, absT, effectiveN, df, priorScaleR);
  const logMax = findLogIntegrandMax(kappa, absT, effectiveN, df, priorScaleR);
  if (!Number.isFinite(logMax)) return null;

  const f: Integrand = (u) => {
    const shifted = logIntegrand(u, kappa, absT, effectiveN, df, priorScaleR) - logMax;
    return !Number.isFinite(shifted) || shifted < -745 ? 0 : Math.exp(shifted);
  };
  const integral = integrateAdaptiveSimpson(f, 0, 1, 1e-12, 20);
  if (!Number.isFinite(integral) || integral <= 0) return null;

  const logBf10 = logMax + Math.log(integral);
  return {
    bf10: Math.exp(logBf10),
    bf01: Math.exp(-logBf10),
    logBf10,
    log10Bf10: logBf10 / Math.LN10,
    priorScaleR,
    effectiveN,
    df,
  };
}

/** The robustness curve: the 12-point grid plus `selectedR` when off-grid. */
export function jzsRobustnessCurve(
  t: number,
  effectiveN: number,
  df: number,
  selectedR: number,
): JzsRobustnessPoint[] {
  if (!Number.isFinite(selectedR) || selectedR <= 0) return [];
  const scales = [...JZS_ROBUSTNESS_GRID_R];
  if (!scales.some((g) => Math.abs(g - selectedR) <= 1e-9)) scales.push(selectedR);
  scales.sort((a, b) => a - b);
  const points: JzsRobustnessPoint[] = [];
  for (const r of scales) {
    const bf = jzsBayesFactor(t, effectiveN, df, r);
    if (bf) points.push({ priorScaleR: r, bf10: bf.bf10, bf01: bf.bf01, log10Bf10: bf.log10Bf10 });
  }
  return points;
}

/** A prior scale as printed in a row label ("0.7071", not the full double). */
const fmtR = (r: number) => String(Number(r.toFixed(4)));

/**
 * BF10/BF01/log10 rows plus the robustness curve, for a result's t, df and
 * effective sample size (n for one-sample/paired, n1·n2/(n1+n2) pooled).
 */
export function bayesFactorRows(o: {
  t: number | null;
  effectiveN: number;
  df: number | null;
  priorScaleR: number;
  prefix?: string;
}): StatRow[] {
  const prefix = o.prefix ?? "";
  if (o.t == null || o.df == null) return [];
  const bf = jzsBayesFactor(o.t, o.effectiveN, o.df, o.priorScaleR);
  if (!bf) return [];
  const rows: StatRow[] = [
    { label: `${prefix}Bayes factor BF10 (JZS, r = ${fmtR(o.priorScaleR)})`, value: bf.bf10 },
    { label: `${prefix}Bayes factor BF01 (JZS, r = ${fmtR(o.priorScaleR)})`, value: bf.bf01 },
    { label: `${prefix}log10 BF10 (JZS, r = ${fmtR(o.priorScaleR)})`, value: bf.log10Bf10 },
  ];
  for (const point of jzsRobustnessCurve(o.t, o.effectiveN, o.df, o.priorScaleR)) {
    rows.push({
      label: `${prefix}BF10 robustness (r = ${fmtR(point.priorScaleR)})`,
      value: point.bf10,
    });
  }
  return rows;
}

export type TostDecision = "equivalent" | "not-equivalent" | "inconclusive";

export interface TostResult {
  estimate: number;
  se: number;
  df: number;
  lower: number;
  upper: number;
  alpha: number;
  /** t against the lower bound: (estimate − lower)/se. */
  tLower: number;
  /** One-sided P for H01: effect ≤ lower. */
  pLower: number;
  /** t against the upper bound: (estimate − upper)/se. */
  tUpper: number;
  /** One-sided P for H02: effect ≥ upper. */
  pUpper: number;
  /** TOST P value: max(pLower, pUpper); equivalence at level alpha iff < alpha. */
  pTost: number;
  /** The (1 − 2α) CI that TOST looks at, in percent (90 at α = 0.05). */
  ciPercent: number;
  ciLo: number;
  ciHi: number;
  decision: TostDecision;
  equivalent: boolean;
}

/**
 * TOST equivalence for one contrast (Schuirmann 1987; Lakens 2017), the
 * raw-bounds form of CurveBook's `tost_from_contrast`: two one-sided
 * central-t tests; the effect is declared equivalent exactly when the
 * (1 − 2α) CI lies inside [lower, upper]. Null outside the domain
 * (se ≤ 0, df ≤ 0, lower ≥ upper, alpha outside (0, 0.5)).
 */
export function tostEquivalence(o: {
  estimate: number;
  se: number;
  df: number;
  lower: number;
  upper: number;
  alpha: number;
}): TostResult | null {
  const { estimate, se, df, lower, upper, alpha } = o;
  if (!Number.isFinite(estimate) || !Number.isFinite(se) || se <= 0) return null;
  if (!Number.isFinite(df) || df <= 0) return null;
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower >= upper) return null;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return null;

  const tLower = (estimate - lower) / se;
  const tUpper = (estimate - upper) / se;
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  const pLower = clamp01(1 - centralTCdf(tLower, df));
  const pUpper = clamp01(centralTCdf(tUpper, df));
  const pTost = Math.max(pLower, pUpper);

  const ciPercent = (1 - 2 * alpha) * 100;
  const crit = centralTQuantile(1 - alpha, df);
  const ciLo = estimate - crit * se;
  const ciHi = estimate + crit * se;

  const decision: TostDecision =
    pTost < alpha ? "equivalent" : ciHi <= lower || ciLo >= upper ? "not-equivalent" : "inconclusive";
  return {
    estimate,
    se,
    df,
    lower,
    upper,
    alpha,
    tLower,
    pLower,
    tUpper,
    pUpper,
    pTost,
    ciPercent,
    ciLo,
    ciHi,
    decision,
    equivalent: decision === "equivalent",
  };
}

/**
 * The standard error of a t test's estimate from its own result: estimate/t
 * (exact whenever t ≠ 0), else from the two-sided 95% CI's width. Null when
 * neither route yields a positive finite SE.
 */
export function contrastSe(
  estimate: number | null,
  t: number | null,
  df: number | null,
  ciLo: number | null,
  ciHi: number | null,
): number | null {
  if (estimate == null || !Number.isFinite(estimate)) return null;
  if (t != null && Number.isFinite(t) && t !== 0) {
    const se = estimate / t;
    if (Number.isFinite(se) && se > 0) return se;
  }
  if (
    df != null &&
    Number.isFinite(df) &&
    df > 0 &&
    ciLo != null &&
    ciHi != null &&
    Number.isFinite(ciLo) &&
    Number.isFinite(ciHi) &&
    ciHi > ciLo
  ) {
    const se = (ciHi - ciLo) / (2 * centralTQuantile(0.975, df));
    if (Number.isFinite(se) && se > 0) return se;
  }
  return null;
}

/** TOST rows for one contrast; `scaleWord` names the tested scale in labels. */
export function tostRows(o: {
  estimate: number | null;
  se: number | null;
  df: number | null;
  lower: number;
  upper: number;
  alpha: number;
  prefix?: string;
}): StatRow[] {
  const prefix = o.prefix ?? "";
  if (o.estimate == null || o.se == null || o.df == null) return [];
  const r = tostEquivalence({
    estimate: o.estimate,
    se: o.se,
    df: o.df,
    lower: o.lower,
    upper: o.upper,
    alpha: o.alpha,
  });
  if (!r) return [];
  const ciLabel = `${Number(r.ciPercent.toFixed(2))}% CI`;
  const verdict =
    r.decision === "equivalent"
      ? "equivalent within bounds"
      : r.decision === "not-equivalent"
        ? "not equivalent (CI outside bounds)"
        : "inconclusive (CI overlaps a bound)";
  return [
    { label: `${prefix}TOST equivalence P value`, value: r.pTost, p: true },
    { label: `${prefix}TOST t (lower bound)`, value: r.tLower },
    { label: `${prefix}TOST P (lower bound)`, value: r.pLower, p: true },
    { label: `${prefix}TOST t (upper bound)`, value: r.tUpper },
    { label: `${prefix}TOST P (upper bound)`, value: r.pUpper, p: true },
    { label: `${prefix}${ciLabel} lower (equivalence)`, value: r.ciLo },
    { label: `${prefix}${ciLabel} upper (equivalence)`, value: r.ciHi },
    { label: `${prefix}TOST verdict: ${verdict}`, value: null },
  ];
}

export interface TostStandardizedResult {
  /** Observed standardized effect δ̂ = t · deltaPerT (Cohen's d unpaired
   *  pooled, d_z paired / one-sample, on the tested — possibly log — scale). */
  estimate: number;
  /** δ units per unit t: √(1/n0 + 1/n1) unpaired, 1/√n paired/one-sample. */
  deltaPerT: number;
  t: number;
  df: number;
  lower: number;
  upper: number;
  alpha: number;
  /** One-sided P against H01: δ ≤ lower, from the noncentral t at the bound. */
  pLower: number;
  /** One-sided P against H02: δ ≥ upper. */
  pUpper: number;
  pTost: number;
  ciPercent: number;
  /** The (1 − 2α) CI for δ, by noncentrality inversion. */
  ciLo: number;
  ciHi: number;
  decision: TostDecision;
  equivalent: boolean;
}

/** The noncentrality λ solving F_nct(t; df, λ) = prob (F decreases in λ),
 *  by bracket expansion from the observed t and bisection. */
function ncpForProb(t: number, df: number, prob: number): number {
  const F = (lam: number) => noncentralTCdf(t, df, lam);
  let lo = t - 1;
  let hi = t + 1;
  let step = 1;
  for (let i = 0; i < 200 && F(lo) < prob; i++) {
    hi = lo;
    lo -= step;
    step *= 2;
  }
  step = 1;
  for (let i = 0; i < 200 && F(hi) > prob; i++) {
    lo = hi;
    hi += step;
    step *= 2;
  }
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    if (F(mid) > prob) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Standardized (δ-scale) TOST equivalence (Round 28 fallthrough, the
 * seq-938 held item): the bounds are in standardized-effect units, and
 * each one-sided test is exact under its bound — the observed t is
 * noncentral t with noncentrality δ/s at the bound δ (Lakens 2017's
 * standardized TOST; the same noncentrality machinery the d CIs use).
 * δ̂ = t·s with s = `deltaPerT`. Null outside the domain, like the
 * raw-bounds TOST.
 */
export function tostStandardized(o: {
  t: number;
  df: number;
  deltaPerT: number;
  lower: number;
  upper: number;
  alpha: number;
}): TostStandardizedResult | null {
  const { t, df, deltaPerT: s, lower, upper, alpha } = o;
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return null;
  if (!Number.isFinite(s) || s <= 0) return null;
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower >= upper) return null;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return null;

  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  const pLower = clamp01(1 - noncentralTCdf(t, df, lower / s));
  const pUpper = clamp01(noncentralTCdf(t, df, upper / s));
  const pTost = Math.max(pLower, pUpper);

  const ciPercent = (1 - 2 * alpha) * 100;
  const ciLo = ncpForProb(t, df, 1 - alpha) * s;
  const ciHi = ncpForProb(t, df, alpha) * s;

  const decision: TostDecision =
    pTost < alpha ? "equivalent" : ciHi <= lower || ciLo >= upper ? "not-equivalent" : "inconclusive";
  return {
    estimate: t * s,
    deltaPerT: s,
    t,
    df,
    lower,
    upper,
    alpha,
    pLower,
    pUpper,
    pTost,
    ciPercent,
    ciLo,
    ciHi,
    decision,
    equivalent: decision === "equivalent",
  };
}

/** Standardized-TOST rows for one contrast; `prefix` names the column. */
export function tostStandardizedRows(o: {
  t: number | null;
  df: number | null;
  deltaPerT: number | null;
  lower: number;
  upper: number;
  alpha: number;
  prefix?: string;
}): StatRow[] {
  const prefix = o.prefix ?? "";
  if (o.t == null || o.df == null || o.deltaPerT == null) return [];
  const r = tostStandardized({
    t: o.t,
    df: o.df,
    deltaPerT: o.deltaPerT,
    lower: o.lower,
    upper: o.upper,
    alpha: o.alpha,
  });
  if (!r) return [];
  const ciLabel = `${Number(r.ciPercent.toFixed(2))}% CI`;
  const verdict =
    r.decision === "equivalent"
      ? "equivalent within bounds"
      : r.decision === "not-equivalent"
        ? "not equivalent (CI outside bounds)"
        : "inconclusive (CI overlaps a bound)";
  return [
    { label: `${prefix}Standardized estimate (δ)`, value: r.estimate },
    { label: `${prefix}TOST (standardized) equivalence P value`, value: r.pTost, p: true },
    { label: `${prefix}TOST (standardized) P (lower bound)`, value: r.pLower, p: true },
    { label: `${prefix}TOST (standardized) P (upper bound)`, value: r.pUpper, p: true },
    { label: `${prefix}${ciLabel} lower (standardized equivalence)`, value: r.ciLo },
    { label: `${prefix}${ciLabel} upper (standardized equivalence)`, value: r.ciHi },
    { label: `${prefix}TOST verdict (standardized): ${verdict}`, value: null },
  ];
}
