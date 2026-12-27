// Two-Class Fisher Linear Discriminant Analysis with LOO CV (Roadmap S2-105).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface LdaRow {
  label: string;
  features: number[];
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseLdaRows(
  text: string,
): { ok: true; rows: LdaRow[]; featureNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: class_label, x1, x2, ..." };
  }

  let featureNames: string[] = [];
  const rows: LdaRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      return { ok: false, error: `Line ${i + 1}: expected "label, x1, x2, ..." (≥2 predictors).` };
    }
    const vals = parts.slice(1).map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      if (i === 0 && rows.length === 0) {
        featureNames = parts.slice(1);
        continue;
      }
      return { ok: false, error: `Line ${i + 1}: feature values must be finite numbers.` };
    }
    const feats = vals as number[];
    if (rows.length > 0 && feats.length !== rows[0].features.length) {
      return { ok: false, error: `Line ${i + 1}: inconsistent number of features.` };
    }
    rows.push({ label: parts[0], features: feats });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid observations found." };
  }
  if (featureNames.length !== rows[0].features.length) {
    featureNames = rows[0].features.map((_, j) => `X${j + 1}`);
  }
  return { ok: true, rows, featureNames };
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const p = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < p; col++) {
    let pivRow = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivRow][col])) pivRow = r;
    }
    if (Math.abs(M[pivRow][col]) < 1e-12) return null;
    if (pivRow !== col) {
      const tmp = M[col];
      M[col] = M[pivRow];
      M[pivRow] = tmp;
    }
    const piv = M[col][col];
    for (let c = col; c <= p; c++) M[col][c] /= piv;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c <= p; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((r) => r[p]);
}

function fitTwoClassCore(
  x0: number[][],
  x1: number[][],
): { w: number[]; threshold: number; d2: number; mu0: number[]; mu1: number[] } | null {
  const n0 = x0.length;
  const n1 = x1.length;
  const p = x0[0].length;
  if (n0 < 2 || n1 < 2 || n0 + n1 - 2 <= p) return null;

  const mu0 = new Array<number>(p).fill(0);
  const mu1 = new Array<number>(p).fill(0);
  for (const r of x0) for (let j = 0; j < p; j++) mu0[j] += r[j];
  for (const r of x1) for (let j = 0; j < p; j++) mu1[j] += r[j];
  for (let j = 0; j < p; j++) {
    mu0[j] /= n0;
    mu1[j] /= n1;
  }

  const sw: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const addSs = (grp: number[][], mu: number[]) => {
    for (const r of grp) {
      for (let j = 0; j < p; j++) {
        const dj = r[j] - mu[j];
        for (let k = 0; k < p; k++) {
          sw[j][k] += dj * (r[k] - mu[k]);
        }
      }
    }
  };
  addSs(x0, mu0);
  addSs(x1, mu1);
  const dfW = n0 + n1 - 2;
  for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) sw[j][k] /= dfW;

  const diff = mu1.map((v, j) => v - mu0[j]);
  const w = solveLinear(sw, diff);
  if (!w) return null;

  let d2 = 0;
  let threshold = 0;
  for (let j = 0; j < p; j++) {
    d2 += diff[j] * w[j];
    threshold += 0.5 * w[j] * (mu0[j] + mu1[j]);
  }
  if (!Number.isFinite(d2) || d2 < 0) return null;
  return { w, threshold, d2, mu0, mu1 };
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export type LdaResult =
  | {
      ok: true;
      classes: [string, string];
      n0: number;
      n1: number;
      p: number;
      weights: number[];
      threshold: number;
      mahalanobisD2: number;
      hotellingT2: number;
      wilksLambda: number;
      fStat: number;
      df1: number;
      df2: number;
      pValue: number;
      apparentAccPct: number;
      looAccPct: number;
      tp: number;
      tn: number;
      fp: number;
      fn: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitLinearDiscriminant(
  rows: LdaRow[],
  featureNames?: string[],
): LdaResult {
  if (rows.length === 0) {
    return { ok: false, error: "No observations provided." };
  }
  const labels = Array.from(new Set(rows.map((r) => r.label))).sort();
  if (labels.length !== 2) {
    return {
      ok: false,
      error: `Exactly 2 classes are required (found ${labels.length}: ${labels.join(", ")}).`,
    };
  }
  const [c0, c1] = labels as [string, string];
  const x0 = rows.filter((r) => r.label === c0).map((r) => r.features);
  const x1 = rows.filter((r) => r.label === c1).map((r) => r.features);
  const p = rows[0].features.length;
  if (p < 2) {
    return { ok: false, error: "At least 2 numeric predictors are required." };
  }
  if (x0.length < 3 || x1.length < 3) {
    return { ok: false, error: "Each class must contain at least 3 observations." };
  }
  const n = x0.length + x1.length;
  if (n < p + 4) {
    return { ok: false, error: `At least ${p + 4} total observations are required for p = ${p}.` };
  }

  const core = fitTwoClassCore(x0, x1);
  if (!core) {
    return { ok: false, error: "Pooled within-class covariance matrix is singular." };
  }

  const n0 = x0.length;
  const n1 = x1.length;
  const dfW = n0 + n1 - 2;
  const hotellingT2 = ((n0 * n1) / (n0 + n1)) * core.d2;
  const df1 = p;
  const df2 = n0 + n1 - p - 1;
  const fStat = (df2 / (dfW * p)) * hotellingT2;
  const wilksLambda = 1 / (1 + hotellingT2 / dfW);
  const pValue = Math.max(0, Math.min(1, 1 - centralFCdf(fStat, df1, df2)));

  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;
  for (const r of x0) {
    if (dot(core.w, r) < core.threshold) tn++;
    else fp++;
  }
  for (const r of x1) {
    if (dot(core.w, r) >= core.threshold) tp++;
    else fn++;
  }
  const apparentAccPct = (100 * (tp + tn)) / n;

  // Exact leave-one-out cross-validation
  let looCorrect = 0;
  for (let i = 0; i < n0; i++) {
    const sub0 = x0.filter((_, idx) => idx !== i);
    const sub = fitTwoClassCore(sub0, x1);
    if (sub && dot(sub.w, x0[i]) < sub.threshold) looCorrect++;
  }
  for (let i = 0; i < n1; i++) {
    const sub1 = x1.filter((_, idx) => idx !== i);
    const sub = fitTwoClassCore(x0, sub1);
    if (sub && dot(sub.w, x1[i]) >= sub.threshold) looCorrect++;
  }
  const looAccPct = (100 * looCorrect) / n;

  const fNames =
    featureNames && featureNames.length === p
      ? featureNames
      : Array.from({ length: p }, (_, j) => `X${j + 1}`);
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Feature / Metric", "Value", "Notes"],
    rows: [
      ...fNames.map((name, j) => [name, core.w[j].toFixed(4), "Fisher weight wⱼ"]),
      ["Mahalanobis D²", core.d2.toFixed(3), `Classes: ${c0} (n=${n0}) vs ${c1} (n=${n1})`],
      ["Wilks' Λ", wilksLambda.toFixed(4), `F(${df1},${df2}) = ${fStat.toFixed(2)}, p = ${fmtP}`],
      ["Apparent Accuracy", `${apparentAccPct.toFixed(1)}%`, `TP=${tp} TN=${tn} FP=${fp} FN=${fn}`],
      ["LOO CV Accuracy", `${looAccPct.toFixed(1)}%`, `${looCorrect} / ${n} correct`],
    ],
  };

  return {
    ok: true,
    classes: [c0, c1],
    n0,
    n1,
    p,
    weights: core.w,
    threshold: core.threshold,
    mahalanobisD2: core.d2,
    hotellingT2,
    wilksLambda,
    fStat,
    df1,
    df2,
    pValue,
    apparentAccPct,
    looAccPct,
    tp,
    tn,
    fp,
    fn,
    tableData,
  };
}
