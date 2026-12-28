// Rosner Generalized ESD Many-Outlier Test & Rorabacher Dixon Q Test (Roadmap S2-182).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseValuesListText(text: string): Result<{ values: number[] }> {
  const tokens = text.split(/[,\s;]+/).map((t) => t.trim()).filter(Boolean);
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) return { ok: false, error: `Invalid numeric token "${tok}".` };
    values.push(v);
  }
  if (values.length < 3) return { ok: false, error: "Need at least 3 finite values." };
  return { ok: true, values };
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb; const qap = aa + 1; const qam = aa - 1;
    let c = 1; let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d; let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const p = 0.5 * betaInc(x, df / 2, 0.5);
  return t >= 0 ? 1 - p : p;
}

function tInv(p: number, df: number): number {
  if (p <= 0.5) return -tInv(1 - p, df);
  let lo = 0; let hi = 2;
  while (tCdf(hi, df) < p && hi < 1e6) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Rorabacher (1991) Dixon Q95 two-sided critical values for n = 3..30
const DIXON_Q95: Record<number, number> = {
  3: 0.970, 4: 0.829, 5: 0.710, 6: 0.625, 7: 0.568, 8: 0.526, 9: 0.493, 10: 0.466,
  11: 0.444, 12: 0.426, 13: 0.410, 14: 0.396, 15: 0.384, 16: 0.374, 17: 0.365, 18: 0.356,
  19: 0.349, 20: 0.342, 21: 0.337, 22: 0.331, 23: 0.326, 24: 0.321, 25: 0.317, 26: 0.312,
  27: 0.308, 28: 0.305, 29: 0.301, 30: 0.298,
};

export interface RosnerResult {
  nOutliers: number;
  outliers: number[];
  steps: { k: number; value: number; rStat: number; lambdaCrit: number; isOutlier: boolean }[];
  tableData: TableData;
}

export function computeRosnerEsd(input: { values: number[]; maxOutliers?: number; alpha?: number }): Result<RosnerResult> {
  const { values, maxOutliers = 3, alpha = 0.05 } = input ?? {};
  if (!Array.isArray(values) || values.length < 6 || !values.every(Number.isFinite)) {
    return { ok: false, error: "Rosner ESD requires at least 6 finite values." };
  }
  if (!Number.isInteger(maxOutliers) || maxOutliers < 1 || maxOutliers >= values.length - 2) {
    return { ok: false, error: "maxOutliers must be an integer in [1, n - 3]." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };

  const n = values.length;
  const rem = values.slice();
  const steps: RosnerResult["steps"] = [];
  for (let i = 0; i < maxOutliers; i++) {
    const m = rem.length;
    const mean = rem.reduce((a, b) => a + b, 0) / m;
    const sd = Math.sqrt(rem.reduce((s, x) => s + (x - mean) ** 2, 0) / (m - 1));
    if (sd === 0) {
      steps.push({ k: i + 1, value: rem[0], rStat: 0, lambdaCrit: 0, isOutlier: false });
      break;
    }
    let idx = 0; let best = -1;
    for (let j = 0; j < m; j++) {
      const dev = Math.abs(rem[j] - mean);
      if (dev > best) { best = dev; idx = j; }
    }
    const rStat = best / sd;
    const p = 1 - alpha / (2 * (n - i));
    const df = n - i - 2;
    const t = tInv(p, df);
    const lambdaCrit = ((n - i - 1) * t) / Math.sqrt((n - i - 2 + t * t) * (n - i));
    steps.push({ k: i + 1, value: rem[idx], rStat, lambdaCrit, isOutlier: rStat > lambdaCrit });
    rem.splice(idx, 1);
  }
  let nOutliers = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].isOutlier) { nOutliers = i + 1; break; }
  }
  const outliers = steps.slice(0, nOutliers).map((s) => s.value);
  const tableData: TableData = {
    columns: ["Step k", "Value", "R_k", "λ_k", "Flag"],
    rows: steps.map((s) => [String(s.k), s.value.toFixed(4), s.rStat.toFixed(3), s.lambdaCrit.toFixed(3), s.k <= nOutliers ? "Outlier" : "OK"]),
  };
  return { ok: true, nOutliers, outliers, steps, tableData };
}

export interface DixonQResult {
  qStat: number;
  qCrit95: number;
  suspectValue: number;
  isOutlier: boolean;
  tableData: TableData;
}

export function computeDixonQ(input: { values: number[] }): Result<DixonQResult> {
  const { values } = input ?? {};
  if (!Array.isArray(values) || values.length < 3 || values.length > 30 || !values.every(Number.isFinite)) {
    return { ok: false, error: "Dixon Q test requires 3 to 30 finite values." };
  }
  const s = values.slice().sort((a, b) => a - b);
  const range = s[s.length - 1] - s[0];
  if (range === 0) return { ok: false, error: "All values are identical (range = 0)." };
  const qLo = (s[1] - s[0]) / range;
  const qHi = (s[s.length - 1] - s[s.length - 2]) / range;
  const isHi = qHi >= qLo;
  const qStat = isHi ? qHi : qLo;
  const suspectValue = isHi ? s[s.length - 1] : s[0];
  const qCrit95 = DIXON_Q95[s.length];
  const isOutlier = qStat > qCrit95;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Suspect value", suspectValue.toFixed(4)],
      ["Dixon Q", qStat.toFixed(4)],
      ["Critical Q (α=0.05)", qCrit95.toFixed(3)],
      ["Verdict", isOutlier ? "Outlier (p < 0.05)" : "Not significant"],
    ],
  };
  return { ok: true, qStat, qCrit95, suspectValue, isOutlier, tableData };
}
