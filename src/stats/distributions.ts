// Statistical distributions for "plot-function" (seq 203) and "sample size
// & power" (seq 207): Prism's Plot a function plots the normal (z),
// Student's t, F and chi-square densities and the binomial + Poisson mass
// functions (GraphPad FAQ 1578), and the power tool needs the CDFs and
// quantiles of the central distributions plus the noncentral t, F and
// chi-square CDFs. Pure TypeScript, no R: the densities need only the
// log-gamma function (Lanczos), the CDFs add the regularized incomplete
// beta (Numerical Recipes' continued fraction) and incomplete gamma
// (series + continued fraction), and the noncentral CDFs are the standard
// published algorithms — the noncentral t is Algorithm AS 243 (Lenth,
// Applied Statistics 38(1), 1989, as in R's pnt.c: a twin series over the
// incomplete beta), the noncentral F and chi-square are Poisson-mixture
// series over the central F / chi-square CDFs (Johnson, Kotz &
// Balakrishnan). The pin tests (tests/sample-size-power.ts) check them
// against SciPy and the published R pwr values.
//
// Out-of-domain inputs return NaN (the plotter turns a non-finite value
// into a blank, never a made-up number): a negative x for F / chi-square,
// a non-integer k for the discrete mass functions, a non-positive SD /
// degrees of freedom / lambda, or a binomial p outside (0, 1). At x = 0
// the F and chi-square densities are handled explicitly — the log form
// would read 0 · log(0) — so df = 2 gives the finite value, df < 2 gives
// Infinity (the density diverges there), and df > 2 gives 0.

/** log Γ(z) by the Lanczos approximation (g = 7, the Numerical Recipes
 *  coefficients): ~1e-15 accurate for z > 0; the reflection formula covers
 *  0 < z < 0.5. At a non-positive integer Γ has a pole — NaN, never thrown. */
export function lgamma(z: number): number {
  if (!Number.isFinite(z)) return NaN;
  if (z < 0.5) {
    if (Number.isInteger(z)) return NaN;
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  }
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  const zz = z - 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (zz + i);
  const t = zz + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

/** The normal (Gaussian) density at x: φ(x) = exp(−z²/2) / (SD·√(2π)). */
export function normalPdf(x: number, mean: number, sd: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(mean) || !Number.isFinite(sd) || sd <= 0) return NaN;
  const z = (x - mean) / sd;
  return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
}

/** Student's t density at x, with df degrees of freedom. */
export function tPdf(x: number, df: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df) || df <= 0) return NaN;
  return (
    Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) /
    (Math.sqrt(df * Math.PI) * Math.pow(1 + (x * x) / df, (df + 1) / 2))
  );
}

/** The F density at x, with df1 numerator and df2 denominator degrees of
 *  freedom. At x = 0 the density is finite only for df1 = 2 (a constant),
 *  diverges for df1 < 2, and is 0 for df1 > 2. */
export function fPdf(x: number, df1: number, df2: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df1) || !Number.isFinite(df2) || df1 <= 0 || df2 <= 0) return NaN;
  if (x < 0) return NaN;
  if (x === 0) {
    if (df1 < 2) return Infinity;
    if (df1 > 2) return 0;
    return Math.exp(
      lgamma((df1 + df2) / 2) - lgamma(df1 / 2) - lgamma(df2 / 2) + (df1 / 2) * Math.log(df1 / df2),
    );
  }
  return Math.exp(
    lgamma((df1 + df2) / 2) -
      lgamma(df1 / 2) -
      lgamma(df2 / 2) +
      (df1 / 2) * Math.log(df1 / df2) +
      (df1 / 2 - 1) * Math.log(x) -
      ((df1 + df2) / 2) * Math.log(1 + (df1 * x) / df2),
  );
}

/** The chi-square density at x, with df degrees of freedom (a Gamma(df/2,
 *  scale 2)). At x = 0: df = 2 gives 1/2, df < 2 diverges, df > 2 is 0. */
export function chiSquarePdf(x: number, df: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df) || df <= 0) return NaN;
  if (x < 0) return NaN;
  if (x === 0) {
    if (df < 2) return Infinity;
    if (df > 2) return 0;
    return 0.5;
  }
  return Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.log(2) - lgamma(df / 2));
}

/** The binomial mass at k successes in n trials with success probability p. */
export function binomialPmf(k: number, n: number, p: number): number {
  if (
    !Number.isInteger(k) ||
    !Number.isInteger(n) ||
    !Number.isFinite(p) ||
    n < 1 ||
    p <= 0 ||
    p >= 1 ||
    k < 0 ||
    k > n
  )
    return NaN;
  return Math.exp(
    lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p),
  );
}

/** The Poisson mass at k events with mean lambda. */
export function poissonPmf(k: number, lambda: number): number {
  if (!Number.isInteger(k) || !Number.isFinite(lambda) || lambda <= 0 || k < 0) return NaN;
  return Math.exp(-lambda + k * Math.log(lambda) - lgamma(k + 1));
}

// ── CDFs and quantiles (seq 207) ──────────────────────────────────────────

/** log B(a, b) = lgamma(a) + lgamma(b) − lgamma(a + b) without the
 *  cancellation that swamps the Lanczos difference once a + b is huge
 *  (each lgamma is ~z·log z, so their difference inherits ~z·log z·ε of
 *  absolute error). Stirling's series for the large arguments, combined
 *  through log1p so every term stays O(min(a,b)); the small shape (when
 *  only one is large) keeps its Lanczos value. Only called for
 *  a + b ≥ 1e8, where the plain difference already errs by ≥ ~4e-7 in
 *  the exponent; below that the Lanczos form is used unchanged. */
function stableLogBeta(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const stirlingTail = (z: number) => 1 / (12 * z) - 1 / (360 * z ** 3);
  if (lo >= 1e4) {
    // log B = (a−½)log a + (b−½)log b − (a+b−½)log(a+b) + ½log(2π) + tail,
    // with log(a+b) = log(hi) + log1p(lo/hi) and log(hi) = log(lo) +
    // log1p((hi−lo)/lo) so the O(a·log a) terms cancel before rounding.
    return (
      -lo * Math.log1p((hi - lo) / lo) -
      0.5 * Math.log(lo) -
      (hi + lo - 0.5) * Math.log1p(lo / hi) +
      0.5 * Math.log(2 * Math.PI) +
      stirlingTail(hi) + stirlingTail(lo) - stirlingTail(hi + lo)
    );
  }
  // One large shape: Stirling for hi and hi+lo, Lanczos for lo.
  // (hi−½)log hi − (hi+lo−½)log(hi+lo) + lo (the −z terms) combined via
  // log(hi+lo) = log hi + log1p(lo/hi) keeps every term O(lo).
  return (
    -lo * Math.log(hi) -
    (hi + lo - 0.5) * Math.log1p(lo / hi) +
    lo +
    lgamma(lo) +
    stirlingTail(hi) - stirlingTail(hi + lo)
  );
}

/** The regularized incomplete beta I_x(a, b), by Numerical Recipes'
 *  continued fraction (`betacf`): ~1e-14 accurate. NaN outside its domain. */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return NaN;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logB = a + b >= 1e8 ? stableLogBeta(a, b) : lgamma(a) + lgamma(b) - lgamma(a + b);
  // log(1−x) through log1p when x is tiny and b huge: fl(1−x) then carries
  // ~1e-16 absolute error in the log, which b ≥ 1e6 amplifies past 1e-10
  // in the exponent. Ordinary shapes keep the plain log bit-identical.
  const ln1mx = x < 1e-8 && b > 1e6 ? Math.log1p(-x) : Math.log(1 - x);
  // Ordinary shapes keep the original exponent order bit-for-bit; the
  // stable form is used only where a gate above actually fires.
  const bt =
    a + b >= 1e8 || (x < 1e-8 && b > 1e6)
      ? Math.exp(-logB + a * Math.log(x) + b * ln1mx)
      : Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  // Below x=1e-8 the direct fraction always wins: the complementary
  // fraction then evaluates at 1−x ≈ 1, where it degenerates (and where
  // fl(1−x) has already rounded the input away). The NR threshold picks
  // the complement there only when b/a ≳ 1e8 — far outside ordinary
  // shapes — so ordinary calls keep their previous branch.
  if (x < (a + 1) / (a + b + 2) || x < 1e-8) return (bt * incompleteBetaCf(x, a, b)) / a;
  return 1 - (bt * incompleteBetaCf(1 - x, b, a)) / b;
}

function incompleteBetaCf(x: number, a: number, b: number): number {
  // The fraction needs O(√(min(a,b))) iterations near the mean (513 at
  // a=b=1e6, ~2282 at 1e8); the old fixed 200 truncated it into garbage
  // (even negative probabilities) for comparable large shapes. So for
  // comparable shapes (within a factor 10) the cap scales with √min and
  // the EPS break is unchanged — calls that converged within 200 are
  // bit-identical. Skewed shapes keep the legacy 200: their truncation
  // error is ~1e-5 (the noncentral-t twin series pins values built on
  // it), never the O(1) garbage of the comparable case.
  const comparable = Math.min(a, b) * 10 >= Math.max(a, b);
  const MAXIT = comparable
    ? Math.max(200, Math.min(2_000_000, Math.ceil(3 * Math.sqrt(Math.min(a, b))) + 200))
    : 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  // Past shape ~1e150 the products (a+m)(qab+m) and m(b−m) overflow to
  // Infinity before x can scale them back (the t CDF at df=1e308 read
  // NaN through exactly this). There — and only there — the factors are
  // formed as ratios first; ordinary shapes keep the products above.
  const factored = a > 1e150 || b > 1e150;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = factored
      ? ((b - m) / (qam + m2)) * (m * (x / (a + m2)))
      : (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = factored
      ? -((a + m) / (a + m2)) * ((qab + m) / (qap + m2)) * x
      : (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** exp(−x + a·log x − lgamma(a)), the series/fraction prefactor. Past
 *  a ~ 1e4 the plain form cancels catastrophically: a·log x and
 *  lgamma(a) are both ~a·log a, so their difference inherits
 *  ~a·log a·ε of absolute error (≈3e-3 in the exponent at a=5e11, i.e.
 *  ~1e-4 probability noise in the chi-square CDF). Stirling's lgamma
 *  combined through log1p((x−a)/a) keeps every term O(√a). */
function gammaPrefactor(a: number, x: number): number {
  if (a < 1e4) return Math.exp(-x + a * Math.log(x) - lgamma(a));
  const exponent =
    -(x - a) +
    a * Math.log1p((x - a) / a) +
    0.5 * Math.log(a) -
    0.5 * Math.log(2 * Math.PI) -
    1 / (12 * a) +
    1 / (360 * a ** 3);
  return Math.exp(exponent);
}

/** The regularized lower incomplete gamma P(a, x) = γ(a, x)/Γ(a), by
 *  Numerical Recipes' series (x < a+1) and continued fraction (x ≥ a+1).
 *  NaN outside its domain; P(a, 0) = 0. */
export function regularizedIncompleteGammaP(a: number, x: number): number {
  if (!Number.isFinite(a) || a <= 0) return NaN;
  if (Number.isNaN(x)) return NaN;
  // Bug 107 sibling: P(a, ∞) = 1 — the old guard returned NaN, and the
  // continued fraction below turns 0·∞ into NaN, so normalCdf (via
  // z²) and the noncentral t tail both came back NaN past |x| ≈ 1e154.
  if (x === Infinity) return 1;
  if (x <= 0) return 0;
  if (x < a + 1) {
    // The series needs ~7√a terms at x ≈ a (7094 at a=1e6); the old fixed
    // 1000-term cap truncated it into wrong probabilities (P(1e6,1e6)
    // read 0.34 for a true ~0.5001). The cap now scales with √a and the
    // break test is unchanged, so calls that converged within 1000 terms
    // are bit-identical. Past a=1e8 the term count (hence cost) explodes
    // while the cube-root Wilson–Hilferty normal approximation is already
    // accurate to ~1e-9, so huge shapes take it instead. The constants
    // are for the gamma shape a (centre 1 − 1/(9a), variance 1/(9a) —
    // the chi-square form 1 − 2/(9ν) with ν = 2a); sweep 135 found the
    // chi-square constants used verbatim here, shrinking z by ~√2 and
    // erring by up to ~0.08 within one SD of the mean.
    if (a > 1e8) {
      const z = (Math.cbrt(x / a) - (1 - 1 / (9 * a))) / Math.sqrt(1 / (9 * a));
      return normalCdf(z);
    }
    const maxN = Math.max(1000, Math.ceil(20 * Math.sqrt(a)) + 100);
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= maxN; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return sum * gammaPrefactor(a, x);
  }
  return 1 - regularizedIncompleteGammaQ(a, x);
}

/** The regularized upper incomplete gamma Q(a, x) = 1 − P(a, x), by
 *  Numerical Recipes' continued fraction. NaN outside its domain;
 *  Q(a, 0) = 1. */
export function regularizedIncompleteGammaQ(a: number, x: number): number {
  if (!Number.isFinite(a) || a <= 0) return NaN;
  if (Number.isNaN(x)) return NaN;
  // Bug 107 sibling: Q(a, ∞) = 0 (same NaN-through-the-fraction as P).
  if (x === Infinity) return 0;
  if (x <= 0) return 1;
  if (x < a + 1) return 1 - regularizedIncompleteGammaP(a, x);
  // Sweep 134: just past x = a + 1 at huge shapes the fraction below
  // needs O(sqrt(a)) iterations and its fixed 1000 cap truncated it
  // into garbage (Q(1e12, 1e12+1) read 23.6, so P read -22.6) — the
  // mirror of the series truncation the Wilson-Hilferty branch in P
  // already avoids. Within one SD of the mean that approximation is
  // accurate to ~1e-9 and Q is O(1), so its complement loses nothing;
  // farther out the fraction converges in a few hundred steps.
  if (a > 1e8 && x < a + Math.sqrt(a)) {
    const z = (Math.cbrt(x / a) - (1 - 1 / (9 * a))) / Math.sqrt(1 / (9 * a));
    return 1 - normalCdf(z);
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  // Sweep 135: the Wilson–Hilferty gate above (a > 1e8) left the shapes
  // just below it on this fraction, whose fixed 1000 cap already
  // truncates there (Q(1e8, 1e8+1) read 0.5147 for a true 0.49995;
  // convergence takes ~4k iterations). Scale the cap with √a like P's
  // series, clamped at the series' a=1e8 value: past the gate the
  // fraction only runs at x ≥ a+√a, where it converges in a few
  // hundred steps, and the clamp keeps a non-converging huge-a call
  // bounded. Calls that converged within 1000 steps are bit-identical.
  const maxI = Math.max(1000, Math.ceil(20 * Math.sqrt(Math.min(a, 1e8))) + 100);
  for (let i = 1; i <= maxI; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return gammaPrefactor(a, x) * h;
}

/** The standard normal CDF Φ(x), via erf(x/√2) = ±P(1/2, x²/2). In the far
 *  left tail the erf form cancels (P rounds to 1 once Q(½, x²/2) drops
 *  below ~1e-16, returning exactly 0 for x ≲ −8.3 though Φ(−20) ≈ 2.8e-89),
 *  so past −6 the upper incomplete gamma gives the tail directly. */
export function normalCdf(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  if (x < -6) return 0.5 * regularizedIncompleteGammaQ(0.5, (x * x) / 2);
  const z = x / Math.SQRT2;
  const erf = z >= 0 ? regularizedIncompleteGammaP(0.5, z * z) : -regularizedIncompleteGammaP(0.5, z * z);
  return 0.5 * (1 + erf);
}

/** The standard normal quantile, by bisection on Φ: monotone, so the
 *  bracket doubles until it holds p, then 200 halvings pin it to ~1e-12.
 *  NaN for p outside (0, 1). In the far tails (p past 1e-10 either way) Φ
 *  itself cancels to 0/1 and the bisection floors at Φ⁻¹(1e-16) ≈ 8.3 —
 *  a P value of 1e-20 read back 8.37 instead of 9.26 — so there the
 *  bracket bisects the upper tail Φ̄(z) = ½·Q(½, z²/2) directly, which
 *  stays accurate to subnormal P values. */
export function normalQuantile(p: number): number {
  if (!Number.isFinite(p) || p <= 0 || p >= 1) return NaN;
  if (p < 1e-10 || p > 1 - 1e-10) {
    const tail = p <= 0.5 ? p : 1 - p;
    const upperTail = (z: number): number => 0.5 * regularizedIncompleteGammaQ(0.5, (z * z) / 2);
    let lo = 0;
    let hi = 1;
    while (upperTail(hi) > tail) {
      lo = hi;
      hi *= 2;
      if (hi > 1e12) return p <= 0.5 ? -hi : hi;
    }
    for (let i = 0; i < 200; i++) {
      const mid = 0.5 * (lo + hi);
      if (upperTail(mid) > tail) lo = mid;
      else hi = mid;
    }
    const z = 0.5 * (lo + hi);
    return p <= 0.5 ? -z : z;
  }
  return bisectQuantile(normalCdf, p, -1, 1);
}

/** Student's t CDF at t, with df degrees of freedom, via the incomplete
 *  beta: F(t) = 1 − ½·I_{df/(df+t²)}(df/2, ½) for t > 0 (and symmetrically
 *  below 0). NaN for df ≤ 0. */
export function centralTCdf(t: number, df: number): number {
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return NaN;
  if (t === 0) return 0.5;
  if (df > 1e8) {
    // Large df (entered sample sizes reach here: df = n − 1 in sample-size
    // power): the incomplete beta's logΓ(a+b) cancellation first rounds
    // the CDF toward 0.5, then NaNs it (df 1e15 gave 0.572 at t = 0.5).
    // Edgeworth expansion about Φ instead — at df > 1e8 its first omitted
    // term is O(df^-3), far below double resolution beside the kept ones.
    // Past |t| = 40 both φ and the correction underflow doubles, so Φ
    // alone (already far-tail exact) is the value.
    const z = normalCdf(t);
    if (Math.abs(t) > 40) return z;
    const t2 = t * t;
    const corr =
      normalPdf(t, 0, 1) *
      ((t2 * t + t) / (4 * df) +
        (5 * t2 * t2 * t + 16 * t2 * t + 3 * t) / (96 * df * df) +
        (3 * t2 * t2 * t2 * t + 19 * t2 * t2 * t + 17 * t2 * t - 15 * t) / (384 * df * df * df));
    return Math.min(1, Math.max(0, z - corr));
  }
  const x = df / (df + t * t);
  const ib = regularizedIncompleteBeta(x, df / 2, 0.5);
  return t > 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

/** The F CDF at x, with df1 numerator and df2 denominator degrees of
 *  freedom, via the incomplete beta. NaN outside its domain; 0 for x ≤ 0. */
export function centralFCdf(x: number, df1: number, df2: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df1) || !Number.isFinite(df2) || df1 <= 0 || df2 <= 0) return NaN;
  if (x <= 0) return 0;
  if (df1 > 1e8 && df2 > 1e8) {
    // Both dfs huge (sweep 134): neither chi-square limit applies and
    // the beta prefactor's exponent cancels ~df*log2 terms, so its
    // rounding swamps the CDF (bt 21% off at df1 = df2 = 1e16, the
    // CDF at the median reading ~0.6 for a true 0.5), besides the
    // fraction needing O(sqrt(df)) iterations per bisection step.
    // log F is near-normal there: mean/variance from the digamma /
    // trigamma expansions at df/2, plus the Edgeworth skewness term
    // below; the remaining error is O(1/df) past this gate.
    const mean = -1 / df1 - 1 / (3 * df1 * df1) + 1 / df2 + 1 / (3 * df2 * df2);
    const variance =
      2 / df1 + 2 / (df1 * df1) + 4 / (3 * df1 ** 3) + 2 / df2 + 2 / (df2 * df2) + 4 / (3 * df2 ** 3);
    const z = (Math.log(x) - mean) / Math.sqrt(variance);
    // Sweep 135: log F skewness is O(df^-1/2), not O(1/df) — the third
    // cumulant is ψ″(df1/2) − ψ″(df2/2) with ψ″(df/2) ≈
    // −(4/df² + 8/df³ + 8/df⁴). Dropping it read 0.50002821 at
    // (1, 100000001, 1e16), 9.4e-6 off and discontinuous with the
    // chi-square-limit branch just below the gate; symmetric dfs
    // cancel it exactly, which is why the sweep-134 pin missed it.
    // Past |z| = 40 φ underflows and Φ alone is the value; at dfs so
    // huge that variance^1.5 underflows the skewness is far below
    // double resolution, so a non-finite ratio drops the term.
    if (Math.abs(z) > 40) return normalCdf(z);
    const psi2 = (df: number) => -(4 / (df * df) + 8 / df ** 3 + 8 / df ** 4);
    const skewness = (psi2(df1) - psi2(df2)) / variance ** 1.5;
    const corr = Number.isFinite(skewness) ? (skewness / 6) * (z * z - 1) * normalPdf(z, 0, 1) : 0;
    return Math.min(1, Math.max(0, normalCdf(z) - corr));
  }
  if (df2 > 1e8 && df1 <= 1e8) {
    // Large denominator df (entered n in sample-size power): the beta
    // factor NaNs past df2 ≈ 1e10. χ² limit instead — the denominator
    // mean square → 1, so F ≈ χ²(df1)/df1 (error O(1/df2) ≤ 1e-8 here).
    const y = x * df1;
    return Number.isFinite(y) ? centralChiSquareCdf(y, df1) : 1;
  }
  if (df1 > 1e8 && df2 <= 1e8) {
    // Mirror limit: F ≈ df2/χ²(df2), so P(F ≤ x) = 1 − P(χ² ≤ df2/x).
    const y = df2 / x;
    return Number.isFinite(y) ? 1 - centralChiSquareCdf(y, df2) : 0;
  }
  const num = df1 * x;
  // Past num/df2 > 2^53 the beta argument num/(df2+num) rounds to exactly
  // 1 (the +df2 is below one ulp) and the CDF reads 1 at every larger x —
  // the F quantile bisection then stalls at 2^53. There, evaluate the
  // complement y = df2/(df2+num), which stays representable down to
  // subnormal tails. Ordinary x (ratio ≤ 2^53) keeps the direct form.
  // The #284 chi-square-limit branches above keep priority where they apply.
  if (num > df2 * 2 ** 53) return 1 - regularizedIncompleteBeta(df2 / (df2 + num), df2 / 2, df1 / 2);
  return regularizedIncompleteBeta(num / (df2 + num), df1 / 2, df2 / 2);
}

/** The chi-square CDF at x, with df degrees of freedom: P(df/2, x/2).
 *  NaN outside its domain; 0 for x ≤ 0. */
export function centralChiSquareCdf(x: number, df: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df) || df <= 0) return NaN;
  if (x <= 0) return 0;
  return regularizedIncompleteGammaP(df / 2, x / 2);
}

/** Bisection on a monotone CDF: the bracket doubles until it holds p,
 *  then 200 halvings. Shared by the quantiles below. */
function bisectQuantile(cdf: (x: number) => number, p: number, lo: number, hi: number): number {
  let lower = lo;
  let upper = hi;
  // No absolute cap on the bracket: the old `> 1e12` stub returned the
  // bracket end itself as the quantile whenever the true one passed 1e12
  // (every chi-square quantile with df ≳ 5e11, extreme-p F/t quantiles),
  // handing back a value whose CDF is 1, not p. Doubling reaches any
  // finite quantile within ~1100 steps and these CDFs reach p (with
  // cdf(±∞) = 0/1) long before overflow, so the iteration counts below
  // are unreachable guards; ordinary brackets are found in the same few
  // doublings as before, bit-identical.
  for (let i = 0; i < 2100 && cdf(upper) < p; i++) {
    lower = upper;
    upper = upper < 0 ? upper * 2 : upper * 2 + 1;
  }
  for (let i = 0; i < 2100 && cdf(lower) > p; i++) {
    upper = lower;
    lower = lower > 0 ? lower / 2 : lower * 2 - 1;
  }
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lower + upper);
    if (cdf(mid) < p) lower = mid;
    else upper = mid;
  }
  return 0.5 * (lower + upper);
}

/** Student's t quantile, by bisection on the CDF. NaN for p outside (0, 1)
 *  or df ≤ 0. */
export function centralTQuantile(p: number, df: number): number {
  if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(df) || df <= 0) return NaN;
  return bisectQuantile((t) => centralTCdf(t, df), p, -1, 1);
}

/** The F quantile, by bisection on the CDF (x ≥ 0, so the low bracket is
 *  0). NaN for p outside (0, 1) or non-positive degrees of freedom. */
export function centralFQuantile(p: number, df1: number, df2: number): number {
  if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(df1) || !Number.isFinite(df2) || df1 <= 0 || df2 <= 0)
    return NaN;
  return bisectQuantile((x) => centralFCdf(x, df1, df2), p, 0, 1);
}

/** The chi-square quantile, by bisection on the CDF. NaN for p outside
 *  (0, 1) or df ≤ 0. */
export function centralChiSquareQuantile(p: number, df: number): number {
  if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(df) || df <= 0) return NaN;
  return bisectQuantile((x) => centralChiSquareCdf(x, df), p, 0, Math.max(1, df));
}

/** The noncentral t CDF at t, with df degrees of freedom and
 *  noncentrality delta — Algorithm AS 243 (Lenth 1989; R's pnt.c): a twin
 *  series over the incomplete beta, plus Φ(−δ). The twin series needs
 *  ~δ²/2 terms, so the iteration cap is 100,000 rather than R's 100: power
 *  analysis routinely carries δ past 10. The first Poisson weight
 *  ½·exp(−δ²/2) underflows to 0 past |δ| ≈ 38, so there (μ = δ²/2 > 700)
 *  the series is summed outward from the Poisson mode floor(μ) instead
 *  of upward from j = 0 — the anchored weights are O(1/√μ), the beta
 *  factors come from direct `regularizedIncompleteBeta` calls and the
 *  increments from their log forms, so neither the weights nor the
 *  (1−x)^(df/2) factor can underflow (bugs 63 + 80: the old log-space
 *  path still returned a bogus 1.0 at large df and cliffed to 0 past
 *  |δ| > 447). Past |δ| ≈ 1414 (μ > 1e6), or min(μ, df/2) ≥ 7e5, the
 *  series itself loses accuracy (bug 107) and the chi-square limit in
 *  `noncentralTChiSquareLimit` takes over instead. NaN outside its
 *  domain; δ = 0 is the central t. */
export function noncentralTCdf(t: number, df: number, delta: number): number {
  if (!Number.isFinite(t) || !Number.isFinite(df) || !Number.isFinite(delta) || df <= 0) return NaN;
  if (delta === 0) return centralTCdf(t, df);
  if (df > 1e8) {
    // Large df (entered n in sample-size power): AS 243's beta factors
    // NaN (df 1e308 gave NaN at t = 2, δ = 5; df 1e15 gave 0.148). Normal
    // limit Φ(t − δ) with the O(1/df) Edgeworth correction from expanding
    // E[Φ(t·s − δ)] over s = √(χ²/df) — at δ = 0 it reduces to the central
    // expansion's first term. Past |t| or |t − δ| = 40, φ underflows and
    // Φ alone is the value (huge entered δ reads 0/1, as it should).
    const u = t - delta;
    const z = normalCdf(u);
    if (Math.abs(u) > 40 || Math.abs(t) > 40) return z;
    const corr = (normalPdf(u, 0, 1) * u * (1 + t * t)) / (4 * df);
    return Math.min(1, Math.max(0, z - corr));
  }
  let tt = t;
  let del = delta;
  let negdel = false;
  if (t < 0) {
    negdel = true;
    tt = -tt;
    del = -del;
  }
  let tnc = 0;
  // Bug 107: x = t²/(t²+df) must not square t first — tt*tt overflows to
  // Infinity for |t| ≥ 1.34e154, giving x = NaN and silently skipping the
  // series (the CDF then came back as Φ(−δ) alone: 2.87e-7 for a true
  // 1.0). 1/(1+df/t²) is the same ratio, computed from df/tt², which
  // underflows gracefully to 0 (x = 1) instead of overflowing; tt = 0
  // still gives x = 0 (df/0 = ∞).
  const x = 1 / (1 + (df / tt) / tt);
  if (x > 0) {
    const absDel = Math.abs(del);
    // Bug 107, extreme regime: the twin series cannot be trusted here.
    // Three separate failures meet in this corner: (a) the mode-centred
    // weights lose ~1e-16·m·ln m in the m·log μ − lgamma(m+1)
    // cancellation (m = μ ≈ δ²/2) and the 5,000,000-step cap truncates
    // the mode peak mid-sum past |δ| ≳ 8e5 — nct(1e7; 100, 1e7) came
    // back 0.2276 for 0.4812; (b) incompleteBetaCf's MAXIT = 200 stops
    // converging once both a ≈ μ and b = df/2 pass ~7e5 (it returned
    // −0.018 for a beta factor at df = 1e8, δ = 1e5, so nct(1e5; 1e8,
    // 1e5) came back 0 for 0.500). The thresholds sit far inside the
    // safe region — the series is still accurate to ~1e-9 at |δ| = 500
    // and ~1e-10 at |δ| = 1414 (df ≤ 1e5), and the limit is accurate to
    // ~4e-5 at the boundary and ~3e-7 by |δ| = 1e5 — so the handoff has
    // no cliff. The |δ| check comes first so δ² is only formed when
    // |δ| ≤ 1414 (δ² ≤ 2e6 there; δ*δ itself overflows past
    // |δ| ≈ 1.34e154). The limit returns the full CDF; subtract Φ(−δ)
    // here because the shared tail below adds it back — in this regime
    // Φ(−δ) is exactly 0 (δ > 0) or exactly 1 (δ < 0), so this is exact.
    const mu = absDel > 1414.2135623730951 ? Infinity : 0.5 * del * del;
    if (mu === Infinity || (mu >= 7e5 && df >= 1.4e6)) {
      tnc = noncentralTChiSquareLimit(tt, df, del) - normalCdf(-del);
    } else if (mu > 700) {
      // Bugs 63 (remainder) + 80: past μ ≈ 710 the twin series must be
      // summed outward from the Poisson mode — see
      // `noncentralTTwinSeriesModeCentered` below. Summing upward from
      // j = 0 underflows twice (the first weight at |δ| ≳ 38, the beta
      // increment godd₀ = 2·(1−x)^(df/2)·… at large df, freezing I_x at 1
      // and returning a bogus 1.0) and the en ≤ 100000 cap cliffs to 0
      // past |δ| > 447. Past μ ~ 1e300 lgamma overflows, but there the
      // CDF is 0 or 1 to within 1e-300 and the Φ(−δ) term below already
      // gives exactly that.
      tnc = mu > 1e300 ? 0 : noncentralTTwinSeriesModeCentered(x, df, del, mu);
    } else {
      const lambda = 2 * mu;
      // The original linear recurrence, unchanged: below the threshold
      // nothing underflows, so results stay bit-identical to the region
      // that already worked.
      let p = 0.5 * Math.exp(-mu);
      let q = (Math.SQRT2 / Math.sqrt(Math.PI)) * p * del;
      let s = 0.5 - p;
      let a = 0.5;
      const b = 0.5 * df;
      const rxb = Math.pow(1 - x, b);
      const albeta = 0.5 * Math.log(Math.PI) + lgamma(b) - lgamma(a + b);
      let xodd = regularizedIncompleteBeta(x, a, b);
      // Bug 107 (mu-gap limb): godd/geven are proportional to
      // rxb = (1−x)^(df/2), which underflows to exactly 0 once
      // b·|ln(1−x)| ≳ 744 — e.g. t = 39, df = 1e5 gives −754.8, so
      // the increments stayed 0 forever, the beta factors froze at
      // their j = 0 values (≈1), and the series summed to a bogus
      // 1.0 for a true 0.9445. Track both increments in log space
      // instead: they grow by ~x·(a+b)/a per step and re-enter
      // double range around the Poisson mode, exactly where the
      // beta factors need to fall. Math.exp of anything below −745
      // is 0 in JS, so no threshold is needed — decrements that
      // small contribute exactly 0. (Just above the cliff the
      // increments start subnormal and lose bits, so this also
      // repairs the ~1e-4 error at t = 38.6, df = 1e5, δ = 37.)
      const log1mx = Math.log1p(-x);
      let logGodd = Math.log(2) + b * log1mx + a * Math.log(x) - albeta;
      let logGeven = Math.log(b) + Math.log(x) + b * log1mx;
      let xeven = 1 - rxb;
      tnc = p * xodd + q * xeven;
      let en = 1;
      let errbd = Infinity;
      while (errbd > 1e-12 && en <= 100000) {
        a += 1;
        const godd = Math.exp(logGodd);
        const geven = Math.exp(logGeven);
        xodd -= godd;
        xeven -= geven;
        logGodd += Math.log(x) + Math.log(a + b - 1) - Math.log(a);
        logGeven += Math.log(x) + Math.log(a + b - 0.5) - Math.log(a + 0.5);
        p = (p * lambda) / (2 * en);
        q = (q * lambda) / (2 * en + 1);
        s -= p;
        en += 1;
        tnc += p * xodd + q * xeven;
        errbd = 2 * s * (xodd - Math.exp(logGodd));
      }
    }
  }
  tnc += normalCdf(-del);
  if (negdel) tnc = 1 - tnc;
  return Math.min(1, Math.max(0, tnc));
}

/** The noncentral t CDF in the extreme regime (bug 107: |δ| > 1414, or
 *  min(μ, df/2) ≥ 7e5), where the AS 243 twin series loses accuracy.
 *  As |δ| → ∞ at fixed t/δ, T = (Z+δ)/S → δ/S, so for δ > 0
 *  F(t; ν, δ) → P(S ≥ δ/t) = P(χ²_ν ≥ ν(δ/t)²) = Q(ν/2, νδ²/2t²),
 *  and for δ < 0, F(t; ν, δ) = 1 − F(−t; ν, |δ|) with
 *  F(−t; ν, |δ|) = E[Φ(−tS − |δ|)] ≤ Φ(−|δ|) = 0 in double precision,
 *  so F = 1 exactly. The smoothing from Z is O(1/δ²): the limit is
 *  already within ~4e-5 of the true CDF at |δ| = 1414 and ~3e-7 by
 *  |δ| = 1e5 (Gauss–Hermite ground truth). The χ² tail itself is the
 *  exact regularized incomplete gamma while ν ≤ 20000 (the TS series
 *  is accurate to ~1e-12 there) and the Wilson–Hilferty normal
 *  approximation above it (accurate to ~1e-8 at ν = 1e4 and improving
 *  as 1/ν; the gamma series itself stops converging past a ≈ 1e5, so
 *  it cannot carry the large-ν tail). tt > 0 here (the caller only
 *  routes when x > 0). */
function noncentralTChiSquareLimit(tt: number, df: number, del: number): number {
  if (del < 0) return 1;
  const r = del / tt;
  if (df <= 20000) {
    const xArg = (df / 2) * r * r;
    if (!Number.isFinite(xArg)) return 0;
    return regularizedIncompleteGammaQ(df / 2, xArg);
  }
  // Wilson–Hilferty: (χ²_ν/ν)^(1/3) ≈ N(1 − 2/9ν, 2/9ν), so
  // P(χ²_ν > νr²) = 1 − Φ(((r²)^(1/3) − (1 − 2/9ν))/√(2/9ν)).
  const mu = 1 - 2 / (9 * df);
  const sd = Math.sqrt(2 / (9 * df));
  const z = (Math.cbrt(r * r) - mu) / sd;
  // df ≳ 1e307 underflows sd to 0 and z to NaN (r = 1, μ = 1); S → 1
  // almost surely there, so the CDF is the 0/1 step at r = 1.
  if (Number.isNaN(z)) return 0.5;
  return normalCdf(-z);
}

/** The AS 243 twin series for the noncentral t CDF in the large-μ regime
 *  (μ = δ²/2 > 700), summed outward from the Poisson mode m = floor(μ)
 *  instead of upward from j = 0. The twin series is
 *  Σ_j p_j·I_x(j+½, b) + Σ_j q_j·I_x(j+1, b), with p_j the halved Poisson
 *  weights ½·e^(−μ)·μ^j/j! and q_j = q_0·λ^j/(3·5·…·(2j+1)), λ = 2μ.
 *  Anchoring at the mode keeps every quantity representable: p_m and q_m
 *  are O(1/√μ) (computed from their log forms), the beta factors
 *  I_x(m+½, b) and I_x(m+1, b) come from direct
 *  `regularizedIncompleteBeta` calls — no (1−x)^(df/2) factor anywhere,
 *  so the large-df underflow that froze I_x at 1 and returned a bogus
 *  1.0 cannot happen — and the increments godd_m, geven_m come from
 *  their log forms (godd_j = x^(j+½)(1−x)^b/((j+½)·B(j+½, b)) and
 *  geven_j = x^(j+1)(1−x)^b/((j+1)·B(j+1, b))), exponentiated only when
 *  above the underflow floor. From the mode the recurrences run both
 *  ways with the same per-step factors as the j = 0 loop in
 *  `noncentralTCdf` (upward: godd × x(a+b)/(a+1), geven ×
 *  x(a+b+½)/(a+3/2), p × μ/j, q × 2μ/(2j+1); downward: the inverses).
 *  Both weights fall monotonically away from the mode on each side, so
 *  the sum stops once both are 1e-16 of their mode values — the omitted
 *  Poisson tail is then < ~1e-17, since every beta factor is in [0, 1] —
 *  with a 5,000,000-step safety cap per direction (reached only for
 *  |δ| ≳ 8·10⁵, far past any power-analysis input). */
function noncentralTTwinSeriesModeCentered(x: number, df: number, del: number, mu: number): number {
  const b = 0.5 * df;
  const m = Math.floor(mu);
  const logMu = Math.log(mu);
  const logX = Math.log(x);
  const log1mx = Math.log(1 - x);
  // log p_j = log(½) − μ + j·log μ − log j!.
  const logP = (j: number) => Math.log(0.5) - mu + j * logMu - lgamma(j + 1);
  // log |q_j| = log(√2/√π) + log|δ| + log p_j + 2j·ln 2 + 2·log j! − log(2j+1)!.
  const logQ = (j: number) =>
    Math.log(Math.SQRT2 / Math.sqrt(Math.PI)) +
    Math.log(Math.abs(del)) +
    logP(j) +
    2 * j * Math.LN2 +
    2 * lgamma(j + 1) -
    lgamma(2 * j + 2);
  // log godd_j / log geven_j, from the increment forms above.
  const logGodd = (j: number) =>
    (j + 0.5) * logX + b * log1mx - Math.log(j + 0.5) - lgamma(j + 0.5) - lgamma(b) + lgamma(j + 0.5 + b);
  const logGeven = (j: number) =>
    (j + 1) * logX + b * log1mx - Math.log(j + 1) - lgamma(j + 1) - lgamma(b) + lgamma(j + 1 + b);
  const pMode = Math.exp(logP(m));
  const qMode = Math.sign(del) * Math.exp(logQ(m));
  const xoddMode = regularizedIncompleteBeta(x, m + 0.5, b);
  const xevenMode = regularizedIncompleteBeta(x, m + 1, b);
  const logGoddMode = logGodd(m);
  const logGevenMode = logGeven(m);
  const goddMode = logGoddMode > -745 ? Math.exp(logGoddMode) : 0;
  const gevenMode = logGevenMode > -745 ? Math.exp(logGevenMode) : 0;

  let tnc = pMode * xoddMode + qMode * xevenMode;
  const pStop = 1e-16 * pMode;
  const qStop = 1e-16 * Math.max(Math.abs(qMode), pMode);
  const MAX_STEPS = 5000000;

  // Upward from the mode: a = j + ½ rises, xodd/xeven fall by godd/geven.
  let p = pMode;
  let q = qMode;
  let xodd = xoddMode;
  let xeven = xevenMode;
  let godd = goddMode;
  let geven = gevenMode;
  let a = m + 0.5;
  let steps = 0;
  while ((p > pStop || Math.abs(q) > qStop) && steps < MAX_STEPS) {
    xodd -= godd;
    xeven -= geven;
    godd = (godd * x * (a + b)) / (a + 1);
    geven = (geven * x * (a + b + 0.5)) / (a + 1.5);
    a += 1;
    const j = a - 0.5;
    p = (p * mu) / j;
    q = (q * 2 * mu) / (2 * j + 1);
    tnc += p * xodd + q * xeven;
    steps += 1;
  }

  // Downward from the mode: a falls, xodd/xeven rise by godd/geven.
  p = pMode;
  q = qMode;
  xodd = xoddMode;
  xeven = xevenMode;
  godd = goddMode;
  geven = gevenMode;
  a = m + 0.5;
  let j = m;
  steps = 0;
  while ((p > pStop || Math.abs(q) > qStop) && steps < MAX_STEPS && j > 0) {
    const multGodd = a / (x * (a + b - 1));
    const multGeven = (j + 1) / (x * (j + b));
    // A non-finite multiplier means x·(…) underflowed, which only
    // happens where the true increment is already 0 in double precision.
    godd = Number.isFinite(multGodd) ? godd * multGodd : 0;
    geven = Number.isFinite(multGeven) ? geven * multGeven : 0;
    xodd += godd;
    xeven += geven;
    p = (p * j) / mu;
    q = (q * (2 * j + 1)) / (2 * mu);
    j -= 1;
    a -= 1;
    tnc += p * xodd + q * xeven;
    steps += 1;
  }
  return tnc;
}

/** Poisson weights for a Poisson-mixture series, in log space around the
 *  mode: the window covers the mass to < 1e-15, and the weights are
 *  returned normalised (they sum to 1 over the window). Shared by the
 *  noncentral F and chi-square CDFs below.
 *
 *  A huge lambda (a power query at n in the billions) puts millions of
 *  terms in the +-15-sigma window, and every caller paid an incomplete
 *  beta/gamma per term. The weights and the central CDFs they weight vary
 *  on the window's own scale (sigma = sqrt(mu)), so past ~4096 terms the
 *  window is strided to about that many sampled terms — a Riemann sum at
 *  a step far below sigma — and renormalised as before. Below the cap
 *  every term is sampled, exactly as before (ordinary statistics are
 *  bit-identical). */
function poissonMixtureWeights(lambda: number): { j: number; w: number }[] {
  const mu = lambda / 2;
  const mode = Math.floor(mu);
  const spread = 15 * Math.sqrt(mu + 1) + 10;
  const lo = Math.max(0, Math.floor(mode - spread));
  const hi = Math.ceil(mode + spread);
  const step = Math.max(1, Math.ceil((hi - lo + 1) / 4096));
  const logs: number[] = [];
  let maxLog = -Infinity;
  for (let j = lo; j <= hi; j += step) {
    const lj = j * Math.log(mu) - mu - lgamma(j + 1);
    logs.push(lj);
    if (lj > maxLog) maxLog = lj;
  }
  const out: { j: number; w: number }[] = [];
  let wsum = 0;
  for (let k = 0; k < logs.length; k++) {
    const w = Math.exp(logs[k]! - maxLog);
    wsum += w;
    out.push({ j: lo + k * step, w });
  }
  for (const entry of out) entry.w /= wsum;
  return out;
}

/** The noncentral F CDF at x, with df1 numerator and df2 denominator
 *  degrees of freedom and noncentrality lambda — the Poisson-mixture
 *  series over the central F CDFs (Johnson, Kotz & Balakrishnan): Σ_j
 *  e^(−λ/2)(λ/2)^j/j! · F_{F_{df1+2j, df2}}(x). λ = 0 is the central F.
 *  NaN outside its domain; 0 for x ≤ 0. */
export function noncentralFCdf(x: number, df1: number, df2: number, lambda: number): number {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(df1) ||
    !Number.isFinite(df2) ||
    !Number.isFinite(lambda) ||
    df1 <= 0 ||
    df2 <= 0 ||
    lambda < 0
  )
    return NaN;
  if (x <= 0) return 0;
  if (lambda === 0) return centralFCdf(x, df1, df2);
  const y = (df1 * x) / (df2 + df1 * x);
  let sum = 0;
  for (const { j, w } of poissonMixtureWeights(lambda)) {
    sum += w * regularizedIncompleteBeta(y, df1 / 2 + j, df2 / 2);
  }
  return Math.min(1, Math.max(0, sum));
}

/** The noncentral chi-square CDF at x, with df degrees of freedom and
 *  noncentrality lambda — the Poisson-mixture series over the central
 *  chi-square CDFs: Σ_j e^(−λ/2)(λ/2)^j/j! · F_{χ²_{df+2j}}(x). λ = 0 is
 *  the central chi-square. NaN outside its domain; 0 for x ≤ 0. */
export function noncentralChiSquareCdf(x: number, df: number, lambda: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df) || !Number.isFinite(lambda) || df <= 0 || lambda < 0) return NaN;
  if (x <= 0) return 0;
  if (lambda === 0) return centralChiSquareCdf(x, df);
  let sum = 0;
  for (const { j, w } of poissonMixtureWeights(lambda)) {
    sum += w * regularizedIncompleteGammaP(df / 2 + j, x / 2);
  }
  return Math.min(1, Math.max(0, sum));
}
