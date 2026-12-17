// 95% confidence intervals of a proportion (Prism's "Confidence interval
// of a proportion", offered by Fraction of Total): Wilson/Brown — Prism's
// recommendation — or Clopper–Pearson, the exact interval. Pure TypeScript,
// no R round trip, so the values pin directly against SciPy in
// tests/checks.ts. A proportion is x successes in n trials: the
// fraction-of-total caller passes the original value as x and the total it
// divided by as n. A value that is not a proportion of its total (below 0,
// above the total, or a non-positive total) has no interval — null, never
// NaN. Both intervals are 95%; Prism offers no level choice.
import type { FractionOfTotalCI } from "./types";
import { qnorm } from "../lib/normal";

/** The two-sided 95% z value, qnorm(0.975) — the same constant R's Wilson
 *  helper in chi-square.ts uses. */
const Z_95 = 1.959963984540054;

/** Whether x out of n is a proportion at all: a finite count of successes
 *  between 0 and a positive number of trials. Non-integer counts still
 *  qualify — the formulae are defined for real x and n. */
const isProportion = (x: number, n: number) =>
  Number.isFinite(x) && Number.isFinite(n) && n > 0 && x >= 0 && x <= n;

/** Wilson score interval (Wilson 1927; Brown, Cai & DasGupta's
 *  recommendation, which is why Prism lists it first). Closed form:
 *  centre (p + z²/2n) / (1 + z²/n), half-width
 *  z·√(p(1−p)/n + z²/4n²) / (1 + z²/n), clamped to [0, 1]. */
export function wilsonCI(x: number, n: number): [number, number] | null {
  if (!isProportion(x, n)) return null;
  const p = x / n;
  const z2 = Z_95 * Z_95;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (Z_95 * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / denom;
  if (Number.isFinite(centre) && Number.isFinite(half)) {
    return [Math.max(0, centre - half), Math.min(1, centre + half)];
  }
  // Overflow fallback only: at subnormal totals z2/n and z2/(4n²) overflow
  // (n·n underflows to 0), leaving centre/half as NaN though the Wilson
  // limits are finite (centre → ½, half → ½ as n → 0). The same formulae
  // rearranged — centre = ½ + (p−½)·n/(n+z²), half = z·√(np(1−p)+z²/4)/(n+z²)
  // — keep every intermediate finite; engaged only when the direct form
  // breaks, so ordinary results are bit-identical.
  const stableCentre = 0.5 + (p - 0.5) * (n / (n + z2));
  const stableHalf = (Z_95 * Math.sqrt(n * p * (1 - p) + z2 / 4)) / (n + z2);
  if (!Number.isFinite(stableCentre) || !Number.isFinite(stableHalf)) return null;
  return [Math.max(0, stableCentre - stableHalf), Math.min(1, stableCentre + stableHalf)];
}

// ── Clopper–Pearson: the exact interval needs Beta quantiles ──────────
// Lanczos log-Gamma (g = 7, the Numerical Recipes coefficients), the
// continued-fraction incomplete Beta, and a bisection inverse — the same
// construction Numerical Recipes' `betai`/`betacf` use, with bisection
// instead of Newton so the inverse cannot diverge on a flat tail.

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const zz = z - 1;
  let x = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) x += LANCZOS[i] / (zz + i);
  const t = zz + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaCf(a: number, b: number, x: number): number {
  // The fraction needs O(√min(a,b)) iterations near the mean (513 at
  // a=b=1e6, ~2282 at 1e8 — the distributions.ts twin's measured counts,
  // Round 19 #303); a fixed 200 truncated it into garbage for comparable
  // large shapes (I(0.5,1e7,1e7) read 0.415, I(0.5,5e7,5e7) 0.031), even
  // though the Clopper–Pearson tail quantiles at p=0.025/0.975 happened
  // to converge in time. betaQuantile's bisection uses this fraction for
  // every shape with a+b ≤ 1e8, so comparable shapes (within ×10) scale
  // the cap with √min, mirroring #303; the EPS break is unchanged, so
  // calls that converged within 200 are bit-identical. Skewed shapes
  // keep 200: they converge fast at the quantiles actually evaluated.
  const comparable = Math.min(a, b) * 10 >= Math.max(a, b);
  const MAX_ITER = comparable
    ? Math.max(200, Math.min(2_000_000, Math.ceil(3 * Math.sqrt(Math.min(a, b))) + 200))
    : 200;
  const EPS = 3e-14;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-300) d = 1e-300;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** The regularized incomplete Beta I_x(a, b), for a, b > 0 and 0 ≤ x ≤ 1. */
export function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betaCf(a, b, x)) / a;
  return 1 - (bt * betaCf(b, a, 1 - x)) / b;
}

/** The Beta quantile at huge shapes, by the Cornish–Fisher expansion in
 *  the Beta's own mean, SD, skewness and excess kurtosis (all in ratio
 *  form, so nothing overflows at a, b ~ 1e308): q ≈ μ + σ·w(z) with
 *  w(z) = z + γ₁(z²−1)/6 + γ₂(z³−3z)/24 − γ₁²(2z³−5z)/36 at z = Φ⁻¹(p).
 *  The bisection below cannot run there — logΓ(a+b) − logΓ(a) − logΓ(b)
 *  cancels catastrophically (and overflows outright past a+b ≈ 1e306),
 *  so its comparisons go wrong and the bracket settles on garbage
 *  (inverted Clopper–Pearson bounds from n ≈ 3e8 up). At the shapes this
 *  engages (a+b past 1e8 with BOTH shapes large) the expansion's error
 *  is orders below the interval's own width. Sweep 133: it must not
 *  engage on skewed shapes (one shape small, the other huge) — the
 *  skewness there is O(1), the expansion is simply wrong (CP(1, 1e13)
 *  low 1.6e-14 vs the true 2.5e-15; CP(0.001, 1e13) inverted to null),
 *  and those go to the Gamma limit below instead. */
function betaQuantileLarge(p: number, a: number, b: number): number {
  const r = b / a;
  const mu = 1 / (1 + r);
  const oneMinusMu = 1 - mu;
  const s = a + b;
  const variance = (mu * oneMinusMu) / (s + 1);
  const sigma = Math.sqrt(variance);
  if (!(sigma > 0)) return mu;
  const d = 1 - 2 * mu;
  const muProd = mu * oneMinusMu;
  const gamma1 = (2 * d * Math.sqrt(s + 1)) / ((s + 2) * Math.sqrt(muProd));
  const gamma2 =
    (6 * (d * d * (s + 1) - muProd * (s + 2))) / (muProd * (s + 2) * (s + 3));
  const z = qnorm(p);
  const z2 = z * z;
  const z3 = z2 * z;
  const w =
    z +
    (gamma1 * (z2 - 1)) / 6 +
    (gamma2 * (z3 - 3 * z)) / 24 -
    ((gamma1 * gamma1) * (2 * z3 - 5 * z)) / 36;
  const q = mu + sigma * w;
  return Number.isFinite(q) ? Math.min(1, Math.max(0, q)) : mu;
}

/** The regularized lower incomplete Gamma P(a, t) (Numerical Recipes
 *  gser/gcf: series below t = a+1, continued fraction above). Only the
 *  skewed-huge Beta route below needs it, at shapes a ≤ 1e3. */
function incompleteGammaP(a: number, t: number): number {
  if (t <= 0) return 0;
  const gln = logGamma(a);
  if (t < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let i = 0; i < 10000; i++) {
      ap += 1;
      del *= t / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-t + a * Math.log(t) - gln);
  }
  let b = t + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-t + a * Math.log(t) - gln) * h;
}

/** The Gamma(a) quantile, by bisection on log t — the quantile can be
 *  far below double range at tiny shapes (a = 0.001, p = 0.025 is
 *  ~1e-1600), where exp() of the bracket end underflows to 0, which
 *  is the right answer at double precision. */
function gammaQuantile(p: number, a: number): number {
  let hi = Math.max(1, a);
  while (incompleteGammaP(a, hi) < p && hi < 1e308) hi *= 2;
  let lo = -744;
  let hiLog = Math.log(hi);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hiLog) / 2;
    if (incompleteGammaP(a, Math.exp(mid)) < p) lo = mid;
    else hiLog = mid;
  }
  return Math.exp((lo + hiLog) / 2);
}

/** The Beta quantile: the q with I_q(a, b) = p. Bisection on [0, 1] — 80
 *  rounds shrink the bracket past double precision, and the inverse can
 *  never diverge the way a Newton step can on a flat Beta tail. At huge
 *  shapes the bisection's incomplete Beta itself breaks down (see
 *  betaQuantileLarge), so those go to the expansion; ordinary shapes keep
 *  the bisection bit-identical. */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const s = a + b;
  if (s > 1e8 && Math.min(a, b) > 1e3) return betaQuantileLarge(p, a, b);
  if (s > 1e8) {
    // Skewed huge shapes (sweep 133): one shape ≤ 1e3, the other
    // past 1e8. b·Beta(a, b) → Gamma(a) as b grows, and the odds
    // form q = g/(b+g) with g the Gamma(a) quantile carries the
    // first correction: relative error ≲3e-7 at the worst corner
    // (a = 1e3, b = 1e8) and ≲1e-12 once b past 1e12 — against
    // SciPy: CP(1, 1e13) low 2.5317807984e-15, CP(1, 1e308)
    // [2.5317807984e-310, 5.5716433909e-308]. The mirror case
    // (b small, a huge) is the same limit from the top end.
    if (a <= b) {
      const g = gammaQuantile(p, a);
      return g / (b + g);
    }
    const g = gammaQuantile(1 - p, b);
    return 1 - g / (a + g);
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (incompleteBeta(a, b, mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Clopper–Pearson exact interval: [qbeta(α/2, x, n−x+1),
 *  qbeta(1−α/2, x+1, n−x)] at α = 0.05, with the edges pinned — 0
 *  successes has lower bound 0, n successes upper bound 1 (the Beta
 *  quantile is undefined at a = 0, so the edges are handled, not fudged). */
export function clopperPearsonCI(x: number, n: number): [number, number] | null {
  if (!isProportion(x, n)) return null;
  const low = x === 0 ? 0 : betaQuantile(0.025, x, n - x + 1);
  const high = x === n ? 1 : betaQuantile(0.975, x + 1, n - x);
  // Backstop: an interval that came out non-finite or inverted is no
  // interval at all — null (blank, counted upstream), never garbage bounds.
  if (!Number.isFinite(low) || !Number.isFinite(high) || low > high) return null;
  return [low, high];
}

/** The requested 95% CI of the proportion x / n, or null when x is not a
 *  proportion of n. "none" is not an interval — the caller never asks for
 *  one, but a stale saved param still gets null instead of a crash. */
export function proportionCI(
  method: FractionOfTotalCI,
  x: number,
  n: number,
): [number, number] | null {
  if (method === "wilson") return wilsonCI(x, n);
  if (method === "clopper-pearson") return clopperPearsonCI(x, n);
  return null;
}
