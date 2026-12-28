// Sample Size Planning for TOST Equivalence: Parallel Means, 2x2 Crossover BE & Two Proportions (Roadmap S2-160).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function normInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= phigh) {
    const q = p - 0.5;
    const r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}
const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

function logGamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = 0.99999999999980993;
  const zm = z - 1;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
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
  let lo = 0;
  let hi = 12;
  while (tCdf(hi, df) < p && hi < 200) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (tCdf(mid, df) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export type TostPowerResult =
  | { ok: true; nPerArm: number; totalN: number; achievedPower: number; tableData: TableData }
  | { ok: false; error: string };

export function computeTostParallelN(input: {
  sd: number;
  margin: number;
  trueDiff?: number;
  alpha?: number;
  power?: number;
}): TostPowerResult {
  const { sd, margin, trueDiff = 0, alpha = 0.05, power = 0.8 } = input;
  if (![sd, margin, trueDiff, alpha, power].every(Number.isFinite)) {
    return { ok: false, error: "All TOST parallel inputs must be finite." };
  }
  if (sd <= 0 || margin <= 0 || Math.abs(trueDiff) >= margin) {
    return { ok: false, error: "sd > 0, margin > 0, and |trueDiff| < margin required." };
  }
  if (alpha <= 0 || alpha >= 0.5 || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "alpha in (0, 0.5) and power in (0.5, 0.999) required." };
  }

  for (let n = 2; n <= 50000; n++) {
    const df = 2 * n - 2;
    const tCrit = tInv(1 - alpha, df);
    const se = sd * Math.sqrt(2 / n);
    // Normal-approx shifted TOST power using exact t critical value
    const pwr = normCdf((margin - trueDiff) / se - tCrit) - normCdf((-margin - trueDiff) / se + tCrit);
    if (pwr >= power) {
      return {
        ok: true,
        nPerArm: n,
        totalN: 2 * n,
        achievedPower: pwr,
        tableData: {
          columns: ["Design", "Value", "Note"],
          rows: [
            ["Parallel TOST n / arm", String(n), `Total N = ${2 * n}`],
            ["Achieved Power", `${(pwr * 100).toFixed(1)}%`, `Target ${(power * 100).toFixed(0)}%`],
            ["Margin / SD", `${margin} / ${sd}`, `|Δ| = ${trueDiff}`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Required sample size exceeds 50,000 per arm." };
}

export function computeTostBioequivN(input: {
  intraCvPct: number;
  gmr?: number;
  lowerBound?: number;
  upperBound?: number;
  alpha?: number;
  power?: number;
}): TostPowerResult {
  const { intraCvPct, gmr = 0.95, lowerBound = 0.8, upperBound = 1.25, alpha = 0.05, power = 0.8 } = input;
  if (![intraCvPct, gmr, lowerBound, upperBound, alpha, power].every(Number.isFinite)) {
    return { ok: false, error: "All bioequivalence inputs must be finite." };
  }
  if (intraCvPct <= 0 || lowerBound <= 0 || upperBound <= lowerBound || gmr <= lowerBound || gmr >= upperBound) {
    return { ok: false, error: "CV% > 0 and 0 < lowerBound < gmr < upperBound required." };
  }
  if (alpha <= 0 || alpha >= 0.5 || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "alpha in (0, 0.5) and power in (0.5, 0.999) required." };
  }
  const sigmaW = Math.sqrt(Math.log(1 + (intraCvPct / 100) ** 2));
  const mu = Math.log(gmr);
  const lo = Math.log(lowerBound);
  const hi = Math.log(upperBound);

  for (let n = 4; n <= 10000; n += 2) {
    const df = n - 2;
    const tCrit = tInv(1 - alpha, df);
    const se = sigmaW * Math.sqrt(2 / n);
    const pwr = Math.max(0, normCdf((hi - mu) / se - tCrit) - normCdf((lo - mu) / se + tCrit));
    if (pwr >= power) {
      return {
        ok: true,
        nPerArm: n / 2,
        totalN: n,
        achievedPower: pwr,
        tableData: {
          columns: ["Design", "Value", "Note"],
          rows: [
            ["2×2 Crossover BE Total N", String(n), `${n / 2} per sequence`],
            ["Achieved Power", `${(pwr * 100).toFixed(1)}%`, `CV = ${intraCvPct}%, GMR = ${gmr}`],
            ["BE Limits", `[${lowerBound}, ${upperBound}]`, `σ_w = ${sigmaW.toFixed(4)}`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Required BE sample size exceeds 10,000 subjects." };
}

export function computeTostProportionN(input: {
  p1: number;
  p2: number;
  margin: number;
  alpha?: number;
  power?: number;
}): TostPowerResult {
  const { p1, p2, margin, alpha = 0.05, power = 0.8 } = input;
  if (![p1, p2, margin, alpha, power].every(Number.isFinite)) {
    return { ok: false, error: "All proportion TOST inputs must be finite." };
  }
  if (p1 <= 0 || p1 >= 1 || p2 <= 0 || p2 >= 1 || margin <= 0 || Math.abs(p1 - p2) >= margin) {
    return { ok: false, error: "0 < p1, p2 < 1, margin > 0, and |p1 - p2| < margin required." };
  }
  if (alpha <= 0 || alpha >= 0.5 || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "alpha in (0, 0.5) and power in (0.5, 0.999) required." };
  }
  const zA = normInv(1 - alpha);
  const diff = p1 - p2;
  const v = p1 * (1 - p1) + p2 * (1 - p2);
  for (let n = 5; n <= 100000; n++) {
    const se = Math.sqrt(v / n);
    const pwr = Math.max(0, normCdf((margin - diff) / se - zA) - normCdf((-margin - diff) / se + zA));
    if (pwr >= power) {
      return {
        ok: true,
        nPerArm: n,
        totalN: 2 * n,
        achievedPower: pwr,
        tableData: {
          columns: ["Design", "Value", "Note"],
          rows: [
            ["Two-Proportion TOST n / arm", String(n), `Total N = ${2 * n}`],
            ["Achieved Power", `${(pwr * 100).toFixed(1)}%`, `p₁=${p1}, p₂=${p2}, ±${margin}`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Required sample size exceeds 100,000 per arm." };
}
