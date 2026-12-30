// Royston H multivariate normality test (p = 2..4) (Roadmap S2-341).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
    t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

function normCdf(x: number): number {
  return 0.5 * erfcApprox(-x / Math.SQRT2);
}

function normInv(p: number): number {
  const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
  const a1 = -39.69683028665376, a2 = 220.9460984245205, a3 = -275.9285104469687;
  const a4 = 138.3577518672690, a5 = -30.66479806614716, a6 = 2.506628277459239;
  const b1 = -54.47609879822406, b2 = 161.5858368580409, b3 = -155.6989798598866;
  const b4 = 66.80131188771972, b5 = -13.28068155288572;
  const c1 = -0.007784894002430293, c2 = -0.3223964580411365, c3 = -2.400758277161838;
  const c4 = -2.549732539343734, c5 = 4.374664141464968, c6 = 2.938163982698783;
  const d1 = 0.007784695709041462, d2 = 0.3224671290700398, d3 = 2.445134137142996;
  const d4 = 3.754408661907416;
  const pLow = 0.02425;
  if (pc < pLow) {
    const q = Math.sqrt(-2 * Math.log(pc));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (pc <= 1 - pLow) {
    const q = pc - 0.5;
    const r = q * q;
    return (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - pc));
  return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
}

// Wilson–Hilferty chi-square upper-tail p-value approximation.
function chi2UpperTail(x: number, df: number): number {
  if (x <= 0) return 1;
  if (df <= 0) return 0;
  const c = Math.pow(x / df, 1 / 3);
  const mu = 1 - 2 / (9 * df);
  const sigma = Math.sqrt(2 / (9 * df));
  const z = (c - mu) / sigma;
  return Math.min(1, Math.max(0, 0.5 * erfcApprox(z / Math.SQRT2)));
}

export function parseRoystonText(raw: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) {
    return { ok: false, error: "Enter at least 6 multivariate rows (2 to 4 columns each)." };
  }
  const matrix: number[][] = [];
  let pCols = -1;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) {
      return { ok: false, error: `Row ${i + 1}: expected 2 to 4 columns.` };
    }
    if (pCols === -1) pCols = parts.length;
    else if (parts.length !== pCols) {
      return { ok: false, error: `Row ${i + 1}: inconsistent column count (expected ${pCols}).` };
    }
    const vals: number[] = [];
    for (let j = 0; j < parts.length; j++) {
      const v = Number(parts[j]);
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Row ${i + 1}, col ${j + 1}: invalid number "${parts[j]}".` };
      }
      vals.push(v);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix };
}

export interface RoystonResult {
  n: number;
  p: number;
  hStat: number;
  effDf: number;
  pValue: number;
  mvnOk: boolean;
  tableData: TableData;
}

export function computeRoystonMvnNormality(input: {
  matrix: number[][];
}): Result<RoystonResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 6 || !Array.isArray(matrix[0])) {
    return { ok: false, error: "Provide at least 6 rows with 2 to 4 numeric columns." };
  }
  const n = matrix.length;
  const p = matrix[0].length;
  if (p < 2 || p > 4 || n > 200) {
    return { ok: false, error: "Require 2..4 variables and 6 <= n <= 200." };
  }
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== p || matrix[i].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: "All rows must have identical length with finite numbers." };
    }
  }

  // Per-column Blom normal scores and Shapiro–Francia W' statistic.
  const mScores = Array.from({ length: n }, (_, i) => normInv((i + 1 - 0.375) / (n + 0.25)));
  const mMean = mScores.reduce((a, b) => a + b, 0) / n;
  const mVar = mScores.reduce((a, b) => a + (b - mMean) ** 2, 0);

  // Sweep196: W' and pairwise correlations are scale-invariant; normalize
  // each column by max |value| so squares neither overflow (fabricated
  // r=0 at 1e150) nor underflow at extreme magnitudes.
  const cols: number[][] = Array.from({ length: p }, (_, j) => {
    const raw = matrix.map((r) => r[j]);
    const scale = raw.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return scale > 0 ? raw.map((v) => v / scale) : raw;
  });
  const rVals: number[] = [];
  const u = Math.log(n);
  const muSf = -1.2725 + 1.0521 * (Math.log(u) - u);
  const sdSf = 1.0308 - 0.26758 * (Math.log(u) + 2 / u);

  for (let j = 0; j < p; j++) {
    const sorted = [...cols[j]].sort((a, b) => a - b);
    const mean = sorted.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = sorted[i] - mean;
      sxx += dx * dx;
      sxy += dx * (mScores[i] - mMean);
    }
    if (!Number.isFinite(sxx) || sxx <= 0) {
      return { ok: false, error: `Column ${j + 1} has zero variance.` };
    }
    const w = Math.min(1 - 1e-12, Math.max(1e-12, (sxy * sxy) / (sxx * mVar)));
    const z = (Math.log(1 - w) - muSf) / sdSf;
    const pOneTail = Math.min(1 - 1e-12, Math.max(1e-12, normCdf(-z)));
    const rj = Math.pow(normInv(0.5 * pOneTail), 2);
    rVals.push(rj);
  }

  // Pairwise correlation adjustment for effective degrees of freedom (Royston 1992).
  let cSum = 0, pairs = 0;
  for (let a = 0; a < p; a++) {
    const ma = cols[a].reduce((s, v) => s + v, 0) / n;
    for (let b = a + 1; b < p; b++) {
      const mb = cols[b].reduce((s, v) => s + v, 0) / n;
      let num = 0, da2 = 0, db2 = 0;
      for (let i = 0; i < n; i++) {
        const da = cols[a][i] - ma;
        const db = cols[b][i] - mb;
        num += da * db;
        da2 += da * da;
        db2 += db * db;
      }
      const r = num / Math.sqrt(da2 * db2);
      const r5 = Math.pow(Math.abs(r), 5);
      const cr = r5 * (1 - 0.715 * Math.pow(1 - Math.abs(r), 0.715) / Math.max(1, 0.715 + 0.0028 * Math.pow(n, 0.45)));
      cSum += Math.min(0.95, Math.max(0, cr));
      pairs++;
    }
  }
  const cBar = pairs > 0 ? cSum / pairs : 0;
  const effDf = p / (1 + (p - 1) * cBar);
  const hStat = effDf * (rVals.reduce((a, b) => a + b, 0) / p);
  const pValue = chi2UpperTail(hStat, effDf);
  const mvnOk = pValue >= 0.05;

  const tableData: TableData = {
    columns: ["Royston MVN Metric", "Value", "Notes"],
    rows: [
      ["n / Dimensions (p)", `${n} / ${p}`, `Effective df=${effDf.toFixed(3)}`],
      ["Royston H Statistic", hStat.toFixed(4), "Shapiro–Francia aggregate"],
      ["Approx p-value", pValue.toExponential(3), mvnOk ? "Consistent with MVN" : "Reject MVN (α=0.05)"],
    ],
  };
  return finiteOk({ ok: true, n, p, hStat, effDf, pValue, mvnOk, tableData });
}
