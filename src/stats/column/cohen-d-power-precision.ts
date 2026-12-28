// CI-Width Precision Sample Size & Gelman-Carlin Type S / Type M Error Analysis (Roadmap S2-164).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}
const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
const normPdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

function normInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= 1 - plow) {
    const q = p - 0.5; const r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

function logGamma(z: number): number {
  const p = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = 0.99999999999980993; const zm = z - 1;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}
function betacf(a: number, b: number, x: number): number {
  let c = 1; let d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}
function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const bt = Math.exp(logGamma(df / 2 + 0.5) - logGamma(df / 2) - logGamma(0.5) + (df / 2) * Math.log(x) + 0.5 * Math.log(1 - x));
  const ib = x < (df / 2 + 1) / (df / 2 + 2.5) ? (bt * betacf(df / 2, 0.5, x)) / (df / 2) : 1 - (bt * betacf(0.5, df / 2, 1 - x)) / 0.5;
  return t >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}
function tInv(p: number, df: number): number {
  let lo = 0; let hi = 12;
  while (tCdf(hi, df) < p && hi < 200) hi *= 2;
  for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (tCdf(m, df) < p) lo = m; else hi = m; }
  return 0.5 * (lo + hi);
}

export type PrecisionMeanResult =
  | { ok: true; nPerArm: number; achievedHalfWidth: number; tableData: TableData }
  | { ok: false; error: string };

export function computePrecisionMeanN(input: {
  sd: number;
  halfWidth: number;
  alpha?: number;
  twoSample?: boolean;
}): PrecisionMeanResult {
  const { sd, halfWidth, alpha = 0.05, twoSample = false } = input;
  if (![sd, halfWidth, alpha].every(Number.isFinite) || sd <= 0 || halfWidth <= 0 || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "sd > 0, halfWidth > 0, and alpha in (0, 0.5) required." };
  }
  for (let n = 2; n <= 100000; n++) {
    const df = twoSample ? 2 * n - 2 : n - 1;
    const se = twoSample ? sd * Math.sqrt(2 / n) : sd / Math.sqrt(n);
    const hw = tInv(1 - alpha / 2, df) * se;
    if (hw <= halfWidth) {
      return {
        ok: true,
        nPerArm: n,
        achievedHalfWidth: hw,
        tableData: {
          columns: ["Metric", "Value", "Note"],
          rows: [
            [twoSample ? "n per arm" : "Sample size n", String(n), `Target ±${halfWidth}`],
            ["Achieved Half-Width", `±${hw.toFixed(4)}`, `${((1 - alpha) * 100).toFixed(0)}% t-CI (df=${df})`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Required n exceeds 100,000." };
}

export type PrecisionPropResult =
  | { ok: true; n: number; achievedHalfWidth: number; tableData: TableData }
  | { ok: false; error: string };

export function computePrecisionPropN(input: {
  expectedP: number;
  halfWidth: number;
  alpha?: number;
}): PrecisionPropResult {
  const { expectedP, halfWidth, alpha = 0.05 } = input;
  if (![expectedP, halfWidth, alpha].every(Number.isFinite) || expectedP <= 0 || expectedP >= 1 || halfWidth <= 0 || halfWidth >= 0.5 || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "0 < p < 1, 0 < halfWidth < 0.5, and 0 < alpha < 0.5 required." };
  }
  const z = normInv(1 - alpha / 2);
  for (let n = 2; n <= 200000; n++) {
    // Wilson score half-width
    const hw = (z / (1 + (z * z) / n)) * Math.sqrt((expectedP * (1 - expectedP)) / n + (z * z) / (4 * n * n));
    if (hw <= halfWidth) {
      return {
        ok: true,
        n,
        achievedHalfWidth: hw,
        tableData: {
          columns: ["Metric", "Value", "Note"],
          rows: [
            ["Sample size n", String(n), `p = ${expectedP}`],
            ["Wilson Half-Width", `±${hw.toFixed(4)}`, `Target ±${halfWidth}`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Required n exceeds 200,000." };
}

export type TypeSMResult =
  | { ok: true; power: number; typeSError: number; typeMExaggeration: number; tableData: TableData }
  | { ok: false; error: string };

export function computeTypeSMError(input: {
  trueEffect: number;
  se: number;
  alpha?: number;
}): TypeSMResult {
  const { trueEffect, se, alpha = 0.05 } = input;
  if (![trueEffect, se, alpha].every(Number.isFinite) || trueEffect === 0 || se <= 0 || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "trueEffect != 0, se > 0, and alpha in (0, 0.5) required." };
  }
  const mu = Math.abs(trueEffect);
  const zCrit = normInv(1 - alpha / 2);
  const c = zCrit * se;
  const aHi = (c - mu) / se;
  const aLo = (-c - mu) / se;
  const pPos = 1 - normCdf(aHi);
  const pNeg = normCdf(aLo);
  const power = pPos + pNeg;
  const typeSError = power > 0 ? pNeg / power : 0;

  // Exact truncated-normal expected |X| given |X| > c:
  // E[X * 1(X > c)] = mu * pPos + se * phi(aHi)
  // E[-X * 1(X < -c)] = -mu * pNeg + se * phi(aLo)
  const expAbs = mu * (pPos - pNeg) + se * (normPdf(aHi) + normPdf(aLo));
  const typeMExaggeration = power > 0 ? (expAbs / power) / mu : 0;

  return {
    ok: true,
    power,
    typeSError,
    typeMExaggeration,
    tableData: {
      columns: ["Metric", "Value", "Interpretation"],
      rows: [
        ["Power", `${(power * 100).toFixed(1)}%`, `|d| / SE = ${(mu / se).toFixed(2)}`],
        ["Type S (Sign Error)", `${(typeSError * 100).toFixed(2)}%`, "P(wrong sign | sig)"],
        ["Type M (Exaggeration)", `${typeMExaggeration.toFixed(2)}×`, "E(|est|/|true| | sig)"],
      ],
    },
  };
}
