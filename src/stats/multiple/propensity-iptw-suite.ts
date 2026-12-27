// Propensity Score & Stabilized IPTW Causal Inference Suite (Roadmap S2-109).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface IptwRow {
  treat: 0 | 1;
  outcome: number;
  covariates: number[];
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseIptwRows(
  text: string,
): { ok: true; rows: IptwRow[]; covNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: treat (0/1), outcome, x1, [x2...]" };
  }
  let covNames: string[] = [];
  const rows: IptwRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      return { ok: false, error: `Line ${i + 1}: expected "treat, outcome, x1, ...".` };
    }
    const vals = parts.map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      if (i === 0 && rows.length === 0) {
        covNames = parts.slice(2);
        continue;
      }
      return { ok: false, error: `Line ${i + 1}: all entries must be finite numbers.` };
    }
    const t = vals[0]!;
    if (t !== 0 && t !== 1) {
      return { ok: false, error: `Line ${i + 1}: treatment must be 0 or 1.` };
    }
    const covs = vals.slice(2) as number[];
    if (rows.length > 0 && covs.length !== rows[0].covariates.length) {
      return { ok: false, error: `Line ${i + 1}: inconsistent covariate count.` };
    }
    rows.push({ treat: t, outcome: vals[1]!, covariates: covs });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid observations found." };
  }
  if (covNames.length !== rows[0].covariates.length) {
    covNames = rows[0].covariates.map((_, j) => `X${j + 1}`);
  }
  return { ok: true, rows, covNames };
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const m = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < m; col++) {
    let pivRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivRow][col])) pivRow = r;
    }
    if (Math.abs(M[pivRow][col]) < 1e-12) return null;
    if (pivRow !== col) {
      const tmp = M[col];
      M[col] = M[pivRow];
      M[pivRow] = tmp;
    }
    const piv = M[col][col];
    for (let c = col; c <= m; c++) M[col][c] /= piv;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c <= m; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((r) => r[m]);
}

function weightedMeanVar(xs: number[], ws: number[]): { mean: number; variance: number } {
  let wSum = 0;
  let wx = 0;
  for (let i = 0; i < xs.length; i++) {
    wSum += ws[i];
    wx += ws[i] * xs[i];
  }
  const mean = wSum > 0 ? wx / wSum : 0;
  let wv = 0;
  for (let i = 0; i < xs.length; i++) {
    wv += ws[i] * (xs[i] - mean) * (xs[i] - mean);
  }
  const variance = wSum > 0 ? wv / wSum : 0;
  return { mean, variance };
}

function kishEss(ws: number[]): number {
  let s1 = 0;
  let s2 = 0;
  for (const w of ws) {
    s1 += w;
    s2 += w * w;
  }
  return s2 > 0 ? (s1 * s1) / s2 : 0;
}

export type IptwResult =
  | {
      ok: true;
      n: number;
      nTreated: number;
      nControl: number;
      naiveDiff: number;
      ate: number;
      se: number;
      ciLow: number;
      ciHigh: number;
      zStat: number;
      pValue: number;
      maxSmdBefore: number;
      maxSmdAfter: number;
      balancedAfter: boolean;
      essTreated: number;
      essControl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitPropensityIptw(rows: IptwRow[], covNames?: string[]): IptwResult {
  const n = rows.length;
  if (n < 10) {
    return { ok: false, error: "At least 10 observations are required." };
  }
  let nTreated = 0;
  let nControl = 0;
  for (const r of rows) {
    if (r.treat !== 0 && r.treat !== 1) {
      return { ok: false, error: "Treatment must be 0 or 1." };
    }
    if (!Number.isFinite(r.outcome) || r.covariates.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: "All outcomes and covariates must be finite numbers." };
    }
    if (r.treat === 1) nTreated++;
    else nControl++;
  }
  if (nTreated < 3 || nControl < 3) {
    return { ok: false, error: "At least 3 subjects are required in each arm (treated & control)." };
  }

  const pCov = rows[0].covariates.length;
  if (pCov < 1) {
    return { ok: false, error: "At least 1 covariate is required." };
  }

  // Standardize covariates for numerically stable ridge-IRLS logistic fit
  const Xraw = rows.map((r) => r.covariates);
  const means = new Array<number>(pCov).fill(0);
  const sds = new Array<number>(pCov).fill(1);
  for (let j = 0; j < pCov; j++) {
    means[j] = Xraw.reduce((s, r) => s + r[j], 0) / n;
    const v = Xraw.reduce((s, r) => s + (r[j] - means[j]) * (r[j] - means[j]), 0) / n;
    sds[j] = v > 1e-12 ? Math.sqrt(v) : 1;
  }
  const X = Xraw.map((r) => [1, ...r.map((val, j) => (val - means[j]) / sds[j])]);
  const d = pCov + 1;

  // Ridge-stabilized IRLS logistic regression (lambda = 1e-4)
  const beta = new Array<number>(d).fill(0);
  const ridge = 1e-4;
  for (let iter = 0; iter < 25; iter++) {
    const H = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    const g = new Array<number>(d).fill(0);
    for (let i = 0; i < n; i++) {
      let eta = 0;
      for (let j = 0; j < d; j++) eta += X[i][j] * beta[j];
      eta = Math.max(-20, Math.min(20, eta));
      const p = 1 / (1 + Math.exp(-eta));
      const w = Math.max(1e-6, p * (1 - p));
      const diff = rows[i].treat - p;
      for (let j = 0; j < d; j++) {
        g[j] += X[i][j] * diff;
        for (let k = 0; k < d; k++) H[j][k] += w * X[i][j] * X[i][k];
      }
    }
    for (let j = 1; j < d; j++) {
      H[j][j] += ridge;
      g[j] -= ridge * beta[j];
    }
    const step = solveLinear(H, g);
    if (!step) break;
    let maxStep = 0;
    for (let j = 0; j < d; j++) {
      beta[j] += step[j];
      if (Math.abs(step[j]) > maxStep) maxStep = Math.abs(step[j]);
    }
    if (maxStep < 1e-7) break;
  }

  // Stabilized ATE weights with propensity score clamping [0.02, 0.98]
  const pT = nTreated / n;
  const weights = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let eta = 0;
    for (let j = 0; j < d; j++) eta += X[i][j] * beta[j];
    const eRaw = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, eta))));
    const e = Math.max(0.02, Math.min(0.98, eRaw));
    weights[i] = rows[i].treat === 1 ? pT / e : (1 - pT) / (1 - e);
  }

  const x1Cov: number[][] = [];
  const x0Cov: number[][] = [];
  const w1: number[] = [];
  const w0: number[] = [];
  const y1: number[] = [];
  const y0: number[] = [];
  for (let i = 0; i < n; i++) {
    if (rows[i].treat === 1) {
      x1Cov.push(rows[i].covariates);
      w1.push(weights[i]);
      y1.push(rows[i].outcome);
    } else {
      x0Cov.push(rows[i].covariates);
      w0.push(weights[i]);
      y0.push(rows[i].outcome);
    }
  }

  const u1 = new Array<number>(nTreated).fill(1);
  const u0 = new Array<number>(nControl).fill(1);
  let maxSmdBefore = 0;
  let maxSmdAfter = 0;
  const smdRows: string[][] = [];
  const names =
    covNames && covNames.length === pCov
      ? covNames
      : Array.from({ length: pCov }, (_, j) => `X${j + 1}`);

  for (let j = 0; j < pCov; j++) {
    const col1 = x1Cov.map((r) => r[j]);
    const col0 = x0Cov.map((r) => r[j]);
    const pre1 = weightedMeanVar(col1, u1);
    const pre0 = weightedMeanVar(col0, u0);
    const post1 = weightedMeanVar(col1, w1);
    const post0 = weightedMeanVar(col0, w0);
    const poolSdPre = Math.sqrt(0.5 * (pre1.variance + pre0.variance));
    const poolSdPost = Math.sqrt(0.5 * (post1.variance + post0.variance));
    const smdPre = poolSdPre > 1e-12 ? Math.abs(pre1.mean - pre0.mean) / poolSdPre : 0;
    const smdPost = poolSdPost > 1e-12 ? Math.abs(post1.mean - post0.mean) / poolSdPost : 0;
    if (smdPre > maxSmdBefore) maxSmdBefore = smdPre;
    if (smdPost > maxSmdAfter) maxSmdAfter = smdPost;
    smdRows.push([`SMD (${names[j]})`, smdPost.toFixed(3), `Before = ${smdPre.toFixed(3)}`]);
  }

  const naiveDiff = weightedMeanVar(y1, u1).mean - weightedMeanVar(y0, u0).mean;
  const mu1W = weightedMeanVar(y1, w1).mean;
  const mu0W = weightedMeanVar(y0, w0).mean;
  const ate = mu1W - mu0W;

  // Hajek sandwich variance estimator
  const sw1 = w1.reduce((s, w) => s + w, 0);
  const sw0 = w0.reduce((s, w) => s + w, 0);
  const var1 = y1.reduce((s, y, i) => s + Math.pow(w1[i] * (y - mu1W), 2), 0) / (sw1 * sw1);
  const var0 = y0.reduce((s, y, i) => s + Math.pow(w0[i] * (y - mu0W), 2), 0) / (sw0 * sw0);
  const se = Math.sqrt(var1 + var0);
  const ciLow = ate - 1.96 * se;
  const ciHigh = ate + 1.96 * se;
  const zStat = se > 0 ? ate / se : 0;
  const pValue = se > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat))))) : 1;

  const essTreated = kishEss(w1);
  const essControl = kishEss(w0);
  const balancedAfter = maxSmdAfter < 0.1;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Naive Diff (T−C)", naiveDiff.toFixed(3), "Unadjusted"],
      ["IPTW ATE (Hajek)", ate.toFixed(3), `95% CI [${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]`],
      ["z-test (vs 0)", zStat.toFixed(2), `p = ${fmtP}, SE = ${se.toFixed(3)}`],
      ["Effective N (ESS)", `${essTreated.toFixed(1)} / ${essControl.toFixed(1)}`, `Raw: ${nTreated} / ${nControl}`],
      ...smdRows,
    ],
  };

  return {
    ok: true,
    n,
    nTreated,
    nControl,
    naiveDiff,
    ate,
    se,
    ciLow,
    ciHigh,
    zStat,
    pValue,
    maxSmdBefore,
    maxSmdAfter,
    balancedAfter,
    essTreated,
    essControl,
    tableData,
  };
}
