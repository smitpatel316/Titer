// Pure Meta-Analysis engine: Fixed-Effects, DerSimonian-Laird, REML,
// Cochran's Q / I² / H², Prediction Interval, and Egger's asymmetry test (Roadmap S2-5).
//
// Zero external dependencies. Matches R `metafor::rma` on standard benchmarks
// (including Colditz et al. 1994 BCG 13-trial dataset).

export interface MetaStudy {
  name: string;
  effect: number;
  se: number;
}

export interface Binary2x2Study {
  name: string;
  eventsTreat: number;
  nTreat: number;
  eventsCtrl: number;
  nCtrl: number;
}

export type MetaMethod = "fixed" | "dl" | "reml";

export interface MetaStudyWeight {
  name: string;
  effect: number;
  se: number;
  ciLow: number;
  ciHigh: number;
  weight: number;
  weightPct: number;
}

export interface EggerTestResult {
  intercept: number;
  se: number;
  t: number;
  df: number;
  pValue: number;
}

export interface MetaAnalysisResult {
  method: MetaMethod;
  k: number;
  estimate: number;
  se: number;
  z: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  q: number;
  df: number;
  qPValue: number;
  i2: number;
  h2: number;
  tau2: number;
  tau: number;
  predLow: number | null;
  predHigh: number | null;
  studies: MetaStudyWeight[];
  egger: EggerTestResult | null;
}

// ── Special Functions (zero-dep, ~1e-12+ precision) ─────────────────────

const LANCZOS_COEFF = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

function logGamma(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const g = 7;
  let x = 0.99999999999980993;
  const zm = z - 1;
  for (let i = 0; i < LANCZOS_COEFF.length; i++) {
    x += LANCZOS_COEFF[i]! / (zm + i + 1);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Regularized lower incomplete gamma P(a, x). */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  return 1 - gammaQ(a, x);
}

/** Regularized upper incomplete gamma Q(a, x) via Lentz continued fraction. */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) return 1 - gammaP(a, x);
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function chi2UpperP(stat: number, df: number): number {
  if (df <= 0 || stat <= 0) return 1;
  return Math.max(0, Math.min(1, gammaQ(df / 2, stat / 2)));
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  return sign * gammaP(0.5, ax * ax);
}

function normCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function normPValueTwoSided(z: number): number {
  return Math.max(0, Math.min(1, 2 * (1 - normCdf(Math.abs(z)))));
}

/** Standard normal inverse CDF (Acklam rational approximation, ~1.15e-9 accuracy). */
function normInv(p: number): number {
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q /
      (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
    ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
}

/** Regularized incomplete beta I_x(a, b) via Lentz continued fraction. */
function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  const cf = (aa: number, bb: number, xx: number): number => {
    const fpmin = 1e-300;
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < fpmin) d = fpmin;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + num / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + num / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  };
  if (x < (a + 1) / (a + b + 2)) return (bt * cf(a, b, x)) / a;
  return 1 - (bt * cf(b, a, 1 - x)) / b;
}

function studentTPValueTwoSided(t: number, df: number): number {
  const x = df / (df + t * t);
  return Math.max(0, Math.min(1, betai(df / 2, 0.5, x)));
}

function studentTQuantileUpper(pUpper: number, df: number): number {
  let lo = 0;
  let hi = 10;
  while (studentTPValueTwoSided(hi, df) / 2 > pUpper && hi < 1e6) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (studentTPValueTwoSided(mid, df) / 2 > pUpper) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-10) break;
  }
  return 0.5 * (lo + hi);
}

// ── Public API ──────────────────────────────────────────────────────────

function validate2x2(studies: readonly Binary2x2Study[], continuityCorrection: number): void {
  if (!Number.isFinite(continuityCorrection) || continuityCorrection <= 0) {
    throw new Error("continuityCorrection must be finite and > 0.");
  }
  for (const s of studies) {
    for (const [label, value] of [
      ["eventsTreat", s.eventsTreat],
      ["nTreat", s.nTreat],
      ["eventsCtrl", s.eventsCtrl],
      ["nCtrl", s.nCtrl],
    ] as const) {
      if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
        throw new Error(`Study "${s.name}" ${label} must be a non-negative integer count.`);
      }
    }
    if (s.nTreat === 0 || s.nCtrl === 0) {
      throw new Error(`Study "${s.name}" must have nTreat and nCtrl > 0.`);
    }
    if (s.eventsTreat > s.nTreat || s.eventsCtrl > s.nCtrl) {
      throw new Error(`Study "${s.name}" events cannot exceed the arm size.`);
    }
  }
}

/** Convert 2×2 binary trial counts to log odds ratio + Woolf SE (0.5 correction on zero cells). */
export function binary2x2ToLogOr(
  studies: readonly Binary2x2Study[],
  continuityCorrection = 0.5,
): MetaStudy[] {
  validate2x2(studies, continuityCorrection);
  return studies.map((s) => {
    let a = s.eventsTreat;
    let b = s.nTreat - s.eventsTreat;
    let c = s.eventsCtrl;
    let d = s.nCtrl - s.eventsCtrl;
    if (a === 0 || b === 0 || c === 0 || d === 0) {
      a += continuityCorrection;
      b += continuityCorrection;
      c += continuityCorrection;
      d += continuityCorrection;
    }
    return {
      name: s.name,
      effect: Math.log((a * d) / (b * c)),
      se: Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d),
    };
  });
}

/** Convert 2×2 binary trial counts to log risk ratio + SE (0.5 correction on zero cells). */
export function binary2x2ToLogRr(
  studies: readonly Binary2x2Study[],
  continuityCorrection = 0.5,
): MetaStudy[] {
  validate2x2(studies, continuityCorrection);
  return studies.map((s) => {
    let a = s.eventsTreat;
    let nt = s.nTreat;
    let c = s.eventsCtrl;
    let nc = s.nCtrl;
    if (a === 0 || c === 0 || a === nt || c === nc) {
      a += continuityCorrection;
      nt += 2 * continuityCorrection;
      c += continuityCorrection;
      nc += 2 * continuityCorrection;
    }
    return {
      name: s.name,
      effect: Math.log((a / nt) / (c / nc)),
      se: Math.sqrt(1 / a - 1 / nt + 1 / c - 1 / nc),
    };
  });
}

function estimateTau2Reml(y: readonly number[], v: readonly number[], dlInit: number): number {
  let tau2 = Math.max(0, dlInit);
  for (let iter = 0; iter < 200; iter++) {
    let sumW = 0;
    let sumWy = 0;
    for (let i = 0; i < y.length; i++) {
      const w = 1 / (v[i]! + tau2);
      sumW += w;
      sumWy += w * y[i]!;
    }
    const mu = sumWy / sumW;

    let sumW2 = 0;
    let sumW3 = 0;
    let sumW2r2 = 0;
    for (let i = 0; i < y.length; i++) {
      const w = 1 / (v[i]! + tau2);
      const r = y[i]! - mu;
      const w2 = w * w;
      sumW2 += w2;
      sumW3 += w2 * w;
      sumW2r2 += w2 * r * r;
    }

    // First derivative (score) and expected Fisher information of REML log-likelihood.
    const trP = sumW - sumW2 / sumW;
    const score = 0.5 * (sumW2r2 - trP);
    const info = 0.5 * (sumW2 - (2 * sumW3) / sumW + (sumW2 * sumW2) / (sumW * sumW));
    // Sweep 173: relative tolerances only. Absolute info/step cutoffs
    // were scale-dependent — rescaling effects/SEs by 1e6 made info
    // ~1e-24, so scoring broke at the DL starting value and returned
    // it labelled REML. (runMetaAnalysis also rescales internally.)
    if (!(info > 0) || !Number.isFinite(info) || !Number.isFinite(score)) break;
    const step = score / info;
    if (!Number.isFinite(step)) break;
    const next = Math.max(0, tau2 + step);
    // CodeRabbit #563: an uninformative study's huge v must not set
    // the convergence scale; the median variance is the typical one.
    const sortedV = [...v].sort((a, b) => a - b);
    const scale = Math.max(tau2, next, sortedV[Math.floor(sortedV.length / 2)]!);
    if (Math.abs(next - tau2) <= 1e-12 * scale) {
      tau2 = next;
      break;
    }
    tau2 = next;
  }
  return tau2;
}

function computeEggerTest(y: readonly number[], se: readonly number[]): EggerTestResult | null {
  const k = y.length;
  if (k < 3) return null;
  // OLS regression of standardized effect (y / se) on precision (1 / se).
  // Precision is scaled by the median SE (sweep 173) so se ~1e-200 /
  // 1e200 does not overflow/underflow 1/se; scaling x by a constant
  // leaves the intercept (and its SE) unchanged.
  const sortedSe = [...se].sort((a, b) => a - b);
  const seRef = sortedSe[Math.floor(k / 2)]!;
  const xs = se.map((s) => seRef / s);
  const ys = y.map((yi, i) => yi / se[i]!);
  if (xs.some((x) => !Number.isFinite(x)) || ys.some((v) => !Number.isFinite(v))) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / k;
  const my = ys.reduce((a, b) => a + b, 0) / k;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < k; i++) {
    const dx = xs[i]! - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i]! - my);
  }
  if (sxx <= 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < k; i++) {
    const err = ys[i]! - (intercept + slope * xs[i]!);
    sse += err * err;
  }
  const df = k - 2;
  const s2 = sse / df;
  const seInt = Math.sqrt(s2 * (1 / k + (mx * mx) / sxx));
  if (!Number.isFinite(intercept) || !Number.isFinite(seInt)) return null;
  // Sweep 173: a perfect fit (seInt = 0) with a nonzero intercept is
  // infinitely significant, not t = 0 / P = 1. Only a perfect fit
  // through a zero intercept is t = 0.
  const interceptZero =
    Math.abs(intercept) <= 1e-12 * Math.max(1, Math.abs(my), Math.abs(slope * mx));
  const t = seInt > 0 ? intercept / seInt : interceptZero ? 0 : Math.sign(intercept) * Infinity;
  const pValue = Number.isFinite(t) ? studentTPValueTwoSided(t, df) : 0;
  return { intercept, se: seInt, t, df, pValue };
}

/** Run inverse-variance meta-analysis (Fixed, DerSimonian-Laird, or REML). */
export function runMetaAnalysis(
  studies: readonly MetaStudy[],
  opts?: { method?: MetaMethod; alpha?: number },
): MetaAnalysisResult | { error: string } {
  if (studies.length < 2) {
    return { error: "Meta-analysis requires at least 2 studies." };
  }
  for (let i = 0; i < studies.length; i++) {
    const s = studies[i]!;
    if (!Number.isFinite(s.effect)) {
      return { error: `Study "${s.name}" has a non-finite effect size.` };
    }
    if (!Number.isFinite(s.se) || s.se <= 0) {
      return { error: `Study "${s.name}" must have a strictly positive standard error.` };
    }
  }

  const method: MetaMethod = opts?.method ?? "reml";
  if (method !== "fixed" && method !== "dl" && method !== "reml") {
    return { error: `Unknown method "${String(method)}".` };
  }
  const alpha = opts?.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "alpha must be finite and strictly between 0 and 1." };
  }
  const zCrit = normInv(1 - alpha / 2);
  const k = studies.length;
  const seRaw = studies.map((s) => s.se);
  // Sweep 173: work in units of the median SE so se ~1e-200 / 1e200
  // (or a 1e6 rescale of every effect/SE) neither underflows v = se²
  // to 0 nor overflows it to Infinity. Q, I², H², z and P are
  // scale-invariant; estimate/SE/CI/tau² are scaled back below.
  const sortedSe = [...seRaw].sort((a, b) => a - b);
  const seRef = sortedSe[Math.floor(k / 2)]!;
  const y = studies.map((s) => s.effect / seRef);
  const se = seRaw.map((s) => s / seRef);
  if (y.some((v) => !Number.isFinite(v)) || se.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { error: "Effect sizes and standard errors are too disparate in magnitude to pool." };
  }
  const v = se.map((s) => s * s);
  if (v.some((vi) => !Number.isFinite(vi) || vi <= 0)) {
    return { error: "Standard errors are too disparate in magnitude to pool." };
  }

  // Fixed-effects baseline for Cochran's Q
  const wFixed = v.map((vi) => 1 / vi);
  if (wFixed.some((w) => !Number.isFinite(w))) {
    return { error: "Standard errors are too disparate in magnitude to pool." };
  }
  const sumWFixed = wFixed.reduce((a, b) => a + b, 0);
  const sumW2Fixed = wFixed.reduce((a, w) => a + w * w, 0);
  const thetaFixed = wFixed.reduce((a, w, i) => a + w * y[i]!, 0) / sumWFixed;

  const q = wFixed.reduce((a, w, i) => a + w * (y[i]! - thetaFixed) * (y[i]! - thetaFixed), 0);
  const df = k - 1;
  const qPValue = chi2UpperP(q, df);

  const cDl = sumWFixed - sumW2Fixed / sumWFixed;
  const tau2Dl = cDl > 0 ? Math.max(0, (q - df) / cDl) : 0;

  // Sweep 173: always run REML scoring. The old Q <= df shortcut
  // forced tau² = 0, which is false with unequal variances (e.g.
  // se = .1, 1, 1 with effects 0, .9, .9: Q ≈ 1.59 < 2 yet the REML
  // score at 0 is positive and tau² > 0).
  let tau2 = 0;
  if (method === "dl") tau2 = tau2Dl;
  else if (method === "reml") tau2 = estimateTau2Reml(y, v, tau2Dl);

  // Sweep 173: I²/H² follow metafor. For random-effects methods
  // I² = tau² / (tau² + s²) with s² the typical sampling variance
  // (Higgins–Thompson), H² = 1 / (1 − I²); the Q-based forms are
  // kept for the fixed-effects method only. (For DL the two I²
  // forms coincide algebraically; for REML they do not.)
  let i2: number;
  let h2: number;
  if (method === "fixed") {
    i2 = q > df && q > 0 ? ((q - df) / q) * 100 : 0;
    h2 = q / df;
  } else {
    const s2Typical =
      sumWFixed * sumWFixed - sumW2Fixed > 0
        ? (df * sumWFixed) / (sumWFixed * sumWFixed - sumW2Fixed)
        : 0;
    const i2Frac = tau2 > 0 && s2Typical > 0 ? tau2 / (tau2 + s2Typical) : 0;
    i2 = i2Frac * 100;
    // (tau2+s2)/s2 directly: i2Frac can round to 1 while H2 is finite.
    h2 = tau2 > 0 && s2Typical > 0 ? (tau2 + s2Typical) / s2Typical : 1;
  }

  const weights = v.map((vi) => 1 / (vi + tau2));
  const sumW = weights.reduce((a, b) => a + b, 0);
  const estimateScaled = weights.reduce((a, w, i) => a + w * y[i]!, 0) / sumW;
  const pooledSeScaled = Math.sqrt(1 / sumW);
  const z = estimateScaled / pooledSeScaled;
  const pValue = normPValueTwoSided(z);
  const estimate = estimateScaled * seRef;
  const pooledSe = pooledSeScaled * seRef;
  const ciLow = estimate - zCrit * pooledSe;
  const ciHigh = estimate + zCrit * pooledSe;

  let predLow: number | null = null;
  let predHigh: number | null = null;
  if (k >= 3 && method !== "fixed") {
    const tCrit = studentTQuantileUpper(alpha / 2, k - 2);
    const predSe = Math.sqrt(tau2 + pooledSeScaled * pooledSeScaled) * seRef;
    predLow = estimate - tCrit * predSe;
    predHigh = estimate + tCrit * predSe;
  }

  const studyWeights: MetaStudyWeight[] = studies.map((s, i) => ({
    name: s.name,
    effect: s.effect,
    se: s.se,
    ciLow: s.effect - zCrit * s.se,
    ciHigh: s.effect + zCrit * s.se,
    // Back on the original scale: 1 / (se² + tau²). May legitimately
    // overflow/underflow at extreme SEs; weightPct stays exact.
    weight: weights[i]! / seRef / seRef,
    weightPct: (weights[i]! / sumW) * 100,
  }));

  return {
    method,
    k,
    estimate,
    se: pooledSe,
    z,
    pValue,
    ciLow,
    ciHigh,
    q,
    df,
    qPValue,
    i2,
    h2,
    tau2: tau2 * seRef * seRef,
    tau: Math.sqrt(tau2) * seRef,
    predLow,
    predHigh,
    studies: studyWeights,
    egger: computeEggerTest(studies.map((s) => s.effect), seRaw),
  };
}
