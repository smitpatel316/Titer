// Dependent Correlation Comparison: Overlapping Williams/Steiger & Non-Overlapping Pearson-Filon/Steiger (Roadmap S2-175).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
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
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function tTwoSidedP(t: number, df: number): number {
  const x = df / (df + t * t);
  return Math.min(1, Math.max(0, betaInc(x, df / 2, 0.5)));
}

function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-0.5 * z * z);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z >= 0 ? 1 - p : p;
}

const atanh = (r: number) => 0.5 * Math.log((1 + r) / (1 - r));

export interface OverlappingWilliamsResult {
  diffR: number;
  williamsT: number;
  df: number;
  pValue: number;
  steigerZ: number;
  steigerP: number;
  tableData: TableData;
}

export function computeOverlappingWilliams(input: {
  rjk: number;
  rjh: number;
  rkh: number;
  n: number;
}): Result<OverlappingWilliamsResult> {
  const { rjk, rjh, rkh, n } = input ?? {};
  for (const [k, v] of [["rjk", rjk], ["rjh", rjh], ["rkh", rkh]] as const) {
    if (!Number.isFinite(v) || v <= -1 || v >= 1) return { ok: false, error: `${k} must be strictly in (-1, 1).` };
  }
  if (!Number.isInteger(n) || n < 5) return { ok: false, error: "n must be an integer >= 5." };
  const detR = 1 - rjk * rjk - rjh * rjh - rkh * rkh + 2 * rjk * rjh * rkh;
  if (detR <= 0) return { ok: false, error: "Correlation matrix is not positive definite (det(R) <= 0)." };

  const diffR = rjk - rjh;
  const rBar = 0.5 * (rjk + rjh);
  const df = n - 3;
  const num = diffR * Math.sqrt((n - 1) * (1 + rkh));
  const den = Math.sqrt(2 * ((n - 1) / (n - 3)) * detR + rBar * rBar * Math.pow(1 - rkh, 3));
  const williamsT = num / den;
  const pValue = tTwoSidedP(williamsT, df);

  // Steiger (1980) Fisher-z asymptotic test
  const psi = rkh * (1 - rBar * rBar - rBar * rBar) - 0.5 * (rBar * rBar) * (1 - rBar * rBar - rBar * rBar - rkh * rkh);
  const sBar = psi / ((1 - rBar * rBar) ** 2);
  if (!(2 - 2 * sBar > 0)) return { ok: false, error: "Steiger covariance term is degenerate (s >= 1)." };
  const steigerZ = (atanh(rjk) - atanh(rjh)) * Math.sqrt((n - 3) / (2 - 2 * sBar));
  const steigerP = Math.min(1, 2 * (1 - normCdf(Math.abs(steigerZ))));

  const tableData: TableData = {
    columns: ["Test / Metric", "Statistic", "p-value"],
    rows: [
      ["Δr (r_jk − r_jh)", diffR.toFixed(4), "—"],
      ["Williams' t (df=" + df + ")", williamsT.toFixed(4), pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)],
      ["Steiger's Z (Fisher-z)", steigerZ.toFixed(4), steigerP < 0.0001 ? "<0.0001" : steigerP.toFixed(4)],
    ],
  };
  return { ok: true, diffR, williamsT, df, pValue, steigerZ, steigerP, tableData };
}

export interface NonoverlappingSteigerResult {
  diffR: number;
  zScore: number;
  pValue: number;
  rBar: number;
  tableData: TableData;
}

export function computeNonoverlappingSteiger(input: {
  rjk: number;
  rhm: number;
  rjh: number;
  rjm: number;
  rkh: number;
  rkm: number;
  n: number;
}): Result<NonoverlappingSteigerResult> {
  const { rjk, rhm, rjh, rjm, rkh, rkm, n } = input ?? {};
  for (const [k, v] of [["rjk", rjk], ["rhm", rhm], ["rjh", rjh], ["rjm", rjm], ["rkh", rkh], ["rkm", rkm]] as const) {
    if (!Number.isFinite(v) || v <= -1 || v >= 1) return { ok: false, error: `${k} must be strictly in (-1, 1).` };
  }
  if (!Number.isInteger(n) || n < 5) return { ok: false, error: "n must be an integer >= 5." };

  const diffR = rjk - rhm;
  const rBar = 0.5 * (rjk + rhm);
  const psi = 0.5 * (
    (rjh - rBar * rkh) * (rkm - rkh * rBar) +
    (rjm - rjh * rBar) * (rkh - rBar * rjh) +
    (rjh - rjm * rBar) * (rkm - rBar * rjm) +
    (rjm - rBar * rkm) * (rkh - rkm * rBar)
  );
  const sBar = Math.min(0.999999, Math.max(-0.999999, psi / ((1 - rBar * rBar) ** 2)));
  const zScore = (atanh(rjk) - atanh(rhm)) * Math.sqrt((n - 3) / Math.max(1e-12, 2 - 2 * sBar));
  const pValue = Math.min(1, 2 * (1 - normCdf(Math.abs(zScore))));
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Δr (r_jk − r_hm)", diffR.toFixed(4)],
      ["Steiger's Z (non-overlapping)", zScore.toFixed(4)],
      ["Two-sided p-value", pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)],
    ],
  };
  return { ok: true, diffR, zScore, pValue, rBar, tableData };
}
